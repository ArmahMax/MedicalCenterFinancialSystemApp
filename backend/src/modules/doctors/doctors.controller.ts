import { Router, Request, Response } from 'express';
import { prisma } from '../../db.js';

export const doctorsRouter = Router();

// GET /api/doctors/payouts
doctorsRouter.get('/payouts', async (_req: Request, res: Response): Promise<void> => {
  try {
    const payouts = await prisma.doctorPayout.findMany({
      orderBy: { createdAt: 'desc' },
    });
    res.json(payouts);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/doctors/payouts/calculate
doctorsRouter.post('/calculate', async (req: Request, res: Response): Promise<void> => {
  try {
    const { doctorName, periodMonth, periodYear, consultationsCount, proceduresCount, grossRevenue, facilityFeePct } = req.body;

    const count = await prisma.doctorPayout.count();
    const voucherNumber = `VCH-DOC-${periodYear || 2026}-${String(count + 1).padStart(4, '0')}`;

    const gross = Number(grossRevenue || 18500.00);
    const facPct = Number(facilityFeePct || 40.00); // 40% Hospital facility fee
    const facilityFee = Math.round((gross * (facPct / 100)) * 100) / 100;
    const doctorGross = gross - facilityFee; // 60% Doctor share

    // 7.5% GRA Withholding Tax on consultant/specialist fees
    const whtPct = 7.50;
    const whtAmount = Math.round((doctorGross * (whtPct / 100)) * 100) / 100;
    const netPayable = doctorGross - whtAmount;

    const payout = await prisma.doctorPayout.create({
      data: {
        voucherNumber,
        doctorName: doctorName || 'Dr. E. Narh (OB/GYN)',
        periodMonth: periodMonth || 10,
        periodYear: periodYear || 2026,
        consultationsCount: consultationsCount || 34,
        proceduresCount: proceduresCount || 8,
        grossRevenue: gross,
        facilityFeePct: facPct,
        facilityFeeGhs: facilityFee,
        doctorGrossGhs: doctorGross,
        whtTaxPct: whtPct,
        whtAmountGhs: whtAmount,
        netPayableGhs: netPayable,
        status: 'PENDING_APPROVAL',
      },
    });

    res.json(payout);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/doctors/payouts/:id/disburse
doctorsRouter.post('/:id/disburse', async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const payout = await prisma.doctorPayout.findUnique({ where: { id } });
    if (!payout) {
      res.status(404).json({ error: 'Payout voucher not found' });
      return;
    }

    const updated = await prisma.doctorPayout.update({
      where: { id },
      data: {
        status: 'DISBURSED',
        disbursedAt: new Date(),
      },
    });

    // Auto-post to GL:
    // Debit: Specialist Fees Expense (5300) = Doctor Gross
    // Credit: GRA WHT Payable (2020-02) = WHT Amount
    // Credit: Hospital Bank A/C (1030-01) = Net Payable
    try {
      const entryCount = await prisma.journalEntry.count();
      const entryNumber = `JE-2026-${String(entryCount + 1).padStart(5, '0')}`;

      const expenseAcc = await prisma.chartOfAccount.findUnique({ where: { code: '5300' } });
      const whtAcc = await prisma.chartOfAccount.findUnique({ where: { code: '2020-02' } });
      const bankAcc = await prisma.chartOfAccount.findUnique({ where: { code: '1030-01' } });

      if (expenseAcc && whtAcc && bankAcc) {
        await prisma.journalEntry.create({
          data: {
            entryNumber,
            sourceModule: 'DOCTOR_SETTLEMENT',
            referenceId: payout.voucherNumber,
            description: `Specialist Remuneration Voucher ${payout.voucherNumber} for ${payout.doctorName}`,
            totalAmount: Number(payout.doctorGrossGhs),
            lines: {
              create: [
                { accountId: expenseAcc.id, debit: Number(payout.doctorGrossGhs), credit: 0, costCenter: 'CLINICAL' },
                { accountId: whtAcc.id, debit: 0, credit: Number(payout.whtAmountGhs), costCenter: 'FINANCE' },
                { accountId: bankAcc.id, debit: 0, credit: Number(payout.netPayableGhs), costCenter: 'FINANCE' },
              ],
            },
          },
        });
      }
    } catch (e) {
      console.error('Doctor payout GL error:', e);
    }

    res.json({
      success: true,
      payout: updated,
      remittanceAdvice: {
        voucherNumber: payout.voucherNumber,
        beneficiary: payout.doctorName,
        grossConsultancyShare: payout.doctorGrossGhs,
        graWithholdingTaxDeducted: payout.whtAmountGhs,
        netDisbursed: payout.netPayableGhs,
        status: 'PAID VIA BANK DIRECT DEPOSIT',
        paymentDate: updated.disbursedAt,
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});
