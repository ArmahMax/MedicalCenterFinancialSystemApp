import { Router, Request, Response } from 'express';
import { query, queryOne, execute } from '../../db.js';
import crypto from 'crypto';

export const billingRouter = Router();

// GET /api/billing/tariffs
billingRouter.get('/tariffs', async (_req: Request, res: Response): Promise<void> => {
  try {
    const tariffs = await query('SELECT * FROM Tariff WHERE isActive = 1 ORDER BY code ASC');
    res.json(tariffs);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/billing/patients
billingRouter.get('/patients', async (req: Request, res: Response): Promise<void> => {
  try {
    const q = req.query.q as string;
    let sql = `
      SELECT p.*, s.name as payerSchemeName, s.type as payerSchemeType, s.code as payerSchemeCode
      FROM Patient p
      JOIN PayerScheme s ON p.payerSchemeId = s.id
    `;
    const params: any[] = [];
    if (q) {
      sql += ` WHERE p.fullName LIKE ? OR p.folderNumber LIKE ? OR p.phoneNumber LIKE ?`;
      params.push(`%${q}%`, `%${q}%`, `%${q}%`);
    }
    sql += ` ORDER BY p.folderNumber ASC LIMIT 50`;

    const patients = await query(sql, params);
    // Format to match UI expectation
    const formatted = patients.map((p: any) => ({
      ...p,
      payerScheme: {
        id: p.payerSchemeId,
        code: p.payerSchemeCode,
        name: p.payerSchemeName,
        type: p.payerSchemeType,
      },
    }));
    res.json(formatted);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/billing/shifts/current
billingRouter.get('/shifts/current', async (req: Request, res: Response): Promise<void> => {
  try {
    const shift = await queryOne('SELECT * FROM CashierShift WHERE status = "OPEN" ORDER BY openedAt DESC LIMIT 1');
    res.json(shift);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/billing/bills
billingRouter.post('/bills', async (req: Request, res: Response): Promise<void> => {
  try {
    const { patientId, cashierId, department, items } = req.body;

    const patient = await queryOne<any>(
      `SELECT p.*, s.type as payerSchemeType FROM Patient p JOIN PayerScheme s ON p.payerSchemeId = s.id WHERE p.id = ?`,
      [patientId]
    );

    if (!patient) {
      res.status(404).json({ error: 'Patient not found' });
      return;
    }

    const billId = crypto.randomUUID();
    const [countRow]: any = await query('SELECT COUNT(*) as cnt FROM Bill');
    const billNumber = `BIL-2026-${String(countRow.cnt + 1).padStart(5, '0')}`;

    let totalAmount = 0;
    let insuranceShare = 0;
    let patientPayable = 0;

    for (const item of items) {
      const tariff = await queryOne<any>('SELECT * FROM Tariff WHERE id = ?', [item.tariffId]);
      if (!tariff) continue;

      const qty = item.quantity || 1;
      const unitPrice = Number(tariff.cashPrice);
      let insPart = 0;
      let ptPart = unitPrice * qty;

      if (patient.payerSchemeType === 'NHIS') {
        const nhisRate = Number(tariff.nhisTariff);
        insPart = nhisRate * qty;
        ptPart = Math.max(0, (unitPrice - nhisRate) * qty);
      } else if (patient.payerSchemeType === 'PMHIS') {
        insPart = (unitPrice * qty) * 0.90;
        ptPart = (unitPrice * qty) * 0.10;
      }

      totalAmount += unitPrice * qty;
      insuranceShare += insPart;
      patientPayable += ptPart;

      await execute(
        `INSERT INTO BillItem (id, billId, tariffId, itemCode, itemName, quantity, unitPrice, totalPrice, insuranceShare, patientCoPay)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [crypto.randomUUID(), billId, tariff.id, tariff.code, tariff.name, qty, unitPrice, unitPrice * qty, insPart, ptPart]
      );
    }

    await execute(
      `INSERT INTO Bill (id, billNumber, patientId, cashierId, attendingDoctor, department, totalAmount, insuranceShare, patientPayable, paidAmount, status, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
      [billId, billNumber, patientId, cashierId, 'Dr. E. Narh (OB/GYN)', department || 'OPD', totalAmount, insuranceShare, patientPayable, 0, 'PENDING']
    );

    res.json({ id: billId, billNumber, totalAmount, insuranceShare, patientPayable });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/billing/bills/:id/pay
billingRouter.post('/bills/:id/pay', async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { cashierId, method, amount, momoPhone } = req.body;

    const bill = await queryOne<any>(
      `SELECT b.*, p.fullName as patientName, p.folderNumber, s.name as payerSchemeName
       FROM Bill b
       JOIN Patient p ON b.patientId = p.id
       JOIN PayerScheme s ON p.payerSchemeId = s.id
       WHERE b.id = ?`,
      [id]
    );

    if (!bill) {
      res.status(404).json({ error: 'Bill not found' });
      return;
    }

    const [payCountRow]: any = await query('SELECT COUNT(*) as cnt FROM Payment');
    const receiptNumber = `REC-2026-${String(payCountRow.cnt + 1).padStart(5, '0')}`;
    const paidAmount = Number(amount || bill.patientPayable);
    const txnRef = method === 'MTN_MOMO' ? `MOMO-${Date.now()}` : `CSH-${Date.now().toString().slice(-6)}`;

    await execute(
      `INSERT INTO Payment (id, receiptNumber, billId, cashierId, method, amount, momoPhone, transactionRef, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      [crypto.randomUUID(), receiptNumber, bill.id, cashierId, method || 'CASH', paidAmount, momoPhone || null, txnRef]
    );

    await execute('UPDATE Bill SET status = "PAID", paidAmount = paidAmount + ? WHERE id = ?', [paidAmount, bill.id]);

    // Double-entry General Ledger Posting
    try {
      const [jeCount]: any = await query('SELECT COUNT(*) as cnt FROM JournalEntry');
      const entryNumber = `JE-2026-${String(jeCount.cnt + 1).padStart(5, '0')}`;
      const entryId = crypto.randomUUID();

      const debitCode = method === 'MTN_MOMO' ? '1020-01' : '1010-01';
      const debitAcc = await queryOne<any>('SELECT * FROM ChartOfAccount WHERE code = ?', [debitCode]);
      const creditAcc = await queryOne<any>('SELECT * FROM ChartOfAccount WHERE code = "4100"');

      if (debitAcc && creditAcc) {
        await execute(
          `INSERT INTO JournalEntry (id, entryNumber, entryDate, sourceModule, referenceId, description, totalAmount, createdAt)
           VALUES (?, ?, NOW(), 'POS_BILLING', ?, ?, ?, NOW())`,
          [entryId, entryNumber, receiptNumber, `Receipt ${receiptNumber} for ${bill.patientName} (${method})`, paidAmount]
        );

        await execute(
          `INSERT INTO JournalLine (id, journalEntryId, accountId, debit, credit, costCenter, createdAt)
           VALUES (?, ?, ?, ?, 0, 'OPD', NOW()), (?, ?, ?, 0, ?, 'OPD', NOW())`,
          [crypto.randomUUID(), entryId, debitAcc.id, paidAmount, crypto.randomUUID(), entryId, creditAcc.id, paidAmount]
        );

        await execute('UPDATE ChartOfAccount SET balance = balance + ? WHERE id = ?', [paidAmount, debitAcc.id]);
        await execute('UPDATE ChartOfAccount SET balance = balance + ? WHERE id = ?', [paidAmount, creditAcc.id]);
      }
    } catch (e) {
      console.error('GL Error:', e);
    }

    res.json({
      success: true,
      receipt: {
        receiptNumber,
        billNumber: bill.billNumber,
        patientName: bill.patientName,
        folderNumber: bill.folderNumber,
        payerScheme: bill.payerSchemeName,
        amountPaid: paidAmount,
        paymentMethod: method,
        transactionRef: txnRef,
        date: new Date().toISOString(),
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});
