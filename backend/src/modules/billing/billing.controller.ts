import { Router, Request, Response } from 'express';
import { prisma } from '../../db.js';
import { BillStatus, PaymentMethod, ShiftStatus } from '@prisma/client';

export const billingRouter = Router();

// GET /api/billing/tariffs
billingRouter.get('/tariffs', async (_req: Request, res: Response): Promise<void> => {
  try {
    const tariffs = await prisma.tariff.findMany({
      where: { isActive: true },
      orderBy: { code: 'asc' },
    });
    res.json(tariffs);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/billing/patients
billingRouter.get('/patients', async (req: Request, res: Response): Promise<void> => {
  try {
    const query = (req.query.q as string) || '';
    const patients = await prisma.patient.findMany({
      where: query
        ? {
            OR: [
              { fullName: { contains: query } },
              { folderNumber: { contains: query } },
              { phoneNumber: { contains: query } },
              { policyNumber: { contains: query } },
            ],
          }
        : undefined,
      include: {
        payerScheme: true,
      },
      take: 25,
      orderBy: { folderNumber: 'asc' },
    });
    res.json(patients);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/billing/shifts/current
billingRouter.get('/shifts/current', async (req: Request, res: Response): Promise<void> => {
  try {
    const cashierId = req.query.cashierId as string;
    const shift = await prisma.cashierShift.findFirst({
      where: {
        status: ShiftStatus.OPEN,
        ...(cashierId ? { cashierId } : {}),
      },
      include: {
        cashier: {
          select: { id: true, fullName: true, username: true },
        },
      },
      orderBy: { openedAt: 'desc' },
    });
    res.json(shift);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/billing/shifts/open
billingRouter.post('/shifts/open', async (req: Request, res: Response): Promise<void> => {
  try {
    const { cashierId, openingFloat } = req.body;
    if (!cashierId) {
      res.status(400).json({ error: 'Cashier ID required' });
      return;
    }

    const shiftCount = await prisma.cashierShift.count();
    const shiftNumber = `SFT-2026-${String(shiftCount + 1).padStart(4, '0')}`;

    const shift = await prisma.cashierShift.create({
      data: {
        shiftNumber,
        cashierId,
        openingFloat: openingFloat || 200.00,
        status: ShiftStatus.OPEN,
      },
    });

    res.json(shift);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/billing/shifts/close (Blind shift reconciliation)
billingRouter.post('/shifts/close', async (req: Request, res: Response): Promise<void> => {
  try {
    const { shiftId, cashCounted, notes } = req.body;
    if (!shiftId) {
      res.status(400).json({ error: 'Shift ID required' });
      return;
    }

    const shift = await prisma.cashierShift.findUnique({
      where: { id: shiftId },
      include: { payments: true },
    });

    if (!shift) {
      res.status(404).json({ error: 'Shift not found' });
      return;
    }

    // Sum up payments processed in this shift
    let cashTotal = Number(shift.openingFloat);
    let momoTotal = 0;
    let cardTotal = 0;

    for (const p of shift.payments) {
      const amt = Number(p.amount);
      if (p.method === PaymentMethod.CASH) cashTotal += amt;
      else if (p.method === PaymentMethod.MTN_MOMO || p.method === PaymentMethod.TELECEL_CASH || p.method === PaymentMethod.AT_MONEY) momoTotal += amt;
      else if (p.method === PaymentMethod.POS_CARD) cardTotal += amt;
    }

    const counted = Number(cashCounted || 0);
    const variance = counted - cashTotal;

    const updated = await prisma.cashierShift.update({
      where: { id: shiftId },
      data: {
        closedAt: new Date(),
        cashExpected: cashTotal,
        cashCounted: counted,
        momoExpected: momoTotal,
        cardExpected: cardTotal,
        variance,
        status: ShiftStatus.CLOSED,
        notes,
      },
    });

    res.json({
      shift: updated,
      reconciliation: {
        openingFloat: shift.openingFloat,
        cashExpected: cashTotal,
        cashCounted: counted,
        variance,
        momoTotal,
        cardTotal,
        summary: variance === 0 ? 'BALANCED' : variance > 0 ? 'SURPLUS' : 'DEFICIT',
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/billing/bills
billingRouter.get('/bills', async (_req: Request, res: Response): Promise<void> => {
  try {
    const bills = await prisma.bill.findMany({
      include: {
        patient: {
          include: { payerScheme: true },
        },
        cashier: {
          select: { id: true, fullName: true },
        },
        items: true,
        payments: true,
      },
      take: 50,
      orderBy: { createdAt: 'desc' },
    });
    res.json(bills);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/billing/bills
billingRouter.post('/bills', async (req: Request, res: Response): Promise<void> => {
  try {
    const { patientId, cashierId, attendingDoctor, department, items } = req.body;

    const patient = await prisma.patient.findUnique({
      where: { id: patientId },
      include: { payerScheme: true },
    });

    if (!patient) {
      res.status(404).json({ error: 'Patient not found' });
      return;
    }

    const billCount = await prisma.bill.count();
    const billNumber = `BIL-2026-${String(billCount + 1).padStart(5, '0')}`;

    let totalAmount = 0;
    let insuranceShare = 0;
    let patientPayable = 0;

    const billItemsData: any[] = [];

    for (const item of items) {
      const tariff = await prisma.tariff.findUnique({ where: { id: item.tariffId } });
      if (!tariff) continue;

      const qty = item.quantity || 1;
      let unitPrice = Number(tariff.cashPrice);
      let insPart = 0;
      let ptPart = unitPrice * qty;

      if (patient.payerScheme.type === 'NHIS') {
        const nhisRate = Number(tariff.nhisTariff);
        insPart = nhisRate * qty;
        ptPart = Math.max(0, (unitPrice - nhisRate) * qty); // Top-up / Co-pay
      } else if (patient.payerScheme.type === 'PMHIS') {
        // e.g. Acacia or Nationwide covers 90%
        insPart = (unitPrice * qty) * 0.90;
        ptPart = (unitPrice * qty) * 0.10;
      }

      totalAmount += unitPrice * qty;
      insuranceShare += insPart;
      patientPayable += ptPart;

      billItemsData.push({
        tariffId: tariff.id,
        itemCode: tariff.code,
        itemName: tariff.name,
        quantity: qty,
        unitPrice,
        totalPrice: unitPrice * qty,
        insuranceShare: insPart,
        patientCoPay: ptPart,
      });
    }

    const bill = await prisma.bill.create({
      data: {
        billNumber,
        patientId,
        cashierId,
        attendingDoctor: attendingDoctor || 'Dr. E. Narh (OB/GYN)',
        department: department || 'OPD',
        totalAmount,
        insuranceShare,
        patientPayable,
        status: BillStatus.PENDING,
        items: {
          create: billItemsData,
        },
      },
      include: {
        patient: { include: { payerScheme: true } },
        items: true,
      },
    });

    res.json(bill);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/billing/bills/:id/pay
billingRouter.post('/bills/:id/pay', async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { cashierId, shiftId, method, amount, momoPhone, transactionRef } = req.body;

    const bill = await prisma.bill.findUnique({
      where: { id },
      include: {
        patient: { include: { payerScheme: true } },
        items: true,
      },
    });

    if (!bill) {
      res.status(404).json({ error: 'Bill not found' });
      return;
    }

    const payCount = await prisma.payment.count();
    const receiptNumber = `REC-2026-${String(payCount + 1).padStart(5, '0')}`;
    const paidAmount = Number(amount || bill.patientPayable);

    // Create payment record
    const payment = await prisma.payment.create({
      data: {
        receiptNumber,
        billId: bill.id,
        cashierId,
        shiftId: shiftId || null,
        method: method || PaymentMethod.CASH,
        amount: paidAmount,
        momoPhone: momoPhone || null,
        transactionRef: transactionRef || (method === 'MTN_MOMO' ? `MOMO-${Date.now()}` : null),
      },
    });

    // Update bill status
    const updatedBill = await prisma.bill.update({
      where: { id: bill.id },
      data: {
        paidAmount: { increment: paidAmount },
        status: BillStatus.PAID,
      },
      include: {
        patient: { include: { payerScheme: true } },
        items: true,
        payments: true,
      },
    });

    // -------------------------------------------------------------------------
    // AUTOMATIC DOUBLE-ENTRY GENERAL LEDGER POSTING
    // -------------------------------------------------------------------------
    try {
      const entryCount = await prisma.journalEntry.count();
      const entryNumber = `JE-2026-${String(entryCount + 1).padStart(5, '0')}`;

      // Pick Debit Account: Cash Till 1 (1010-01) or MTN MoMo (1020-01)
      const debitAccountCode = method === PaymentMethod.MTN_MOMO ? '1020-01' : '1010-01';
      const debitAccount = await prisma.chartOfAccount.findUnique({ where: { code: debitAccountCode } });
      
      // Pick Credit Account: OPD Revenue (4100) or Pharmacy (4300)
      const creditAccountCode = bill.department === 'PHARMACY' ? '4300' : '4100';
      const creditAccount = await prisma.chartOfAccount.findUnique({ where: { code: creditAccountCode } });

      if (debitAccount && creditAccount) {
        await prisma.journalEntry.create({
          data: {
            entryNumber,
            sourceModule: 'POS_BILLING',
            referenceId: receiptNumber,
            description: `Patient Checkout receipt ${receiptNumber} for ${bill.patient.fullName} (${method})`,
            totalAmount: paidAmount,
            lines: {
              create: [
                {
                  accountId: debitAccount.id,
                  debit: paidAmount,
                  credit: 0,
                  costCenter: bill.department,
                },
                {
                  accountId: creditAccount.id,
                  debit: 0,
                  credit: paidAmount,
                  costCenter: bill.department,
                },
              ],
            },
          },
        });

        // Update Account Balances
        await prisma.chartOfAccount.update({
          where: { id: debitAccount.id },
          data: { balance: { increment: paidAmount } },
        });
        await prisma.chartOfAccount.update({
          where: { id: creditAccount.id },
          data: { balance: { increment: paidAmount } },
        });
      }
    } catch (glError) {
      console.error('GL Auto-Posting Error:', glError);
    }

    res.json({
      success: true,
      bill: updatedBill,
      payment,
      receipt: {
        facilityName: 'Narh-Bita Hospital',
        facilityAddress: 'P.O. Box CO 1060, Community 4, Tema, Ghana',
        receiptNumber,
        billNumber: bill.billNumber,
        patientName: bill.patient.fullName,
        folderNumber: bill.patient.folderNumber,
        payerScheme: bill.patient.payerScheme.name,
        amountPaid: paidAmount,
        currency: 'GH₵',
        paymentMethod: method,
        transactionRef: payment.transactionRef,
        cashier: 'Kwame Mensah',
        date: payment.createdAt,
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});
