import { Router, Request, Response } from 'express';
import { query, queryOne, execute } from '../../db.js';
import crypto from 'crypto';

export const doctorsRouter = Router();

// GET /api/doctors/payouts
doctorsRouter.get('/payouts', async (_req: Request, res: Response): Promise<void> => {
  try {
    const payouts = await query('SELECT * FROM DoctorPayout ORDER BY createdAt DESC');
    res.json(payouts);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/doctors/calculate
doctorsRouter.post('/calculate', async (req: Request, res: Response): Promise<void> => {
  try {
    const { doctorName, grossRevenue, proceduresCount, consultationsCount } = req.body;
    const [countRow]: any = await query('SELECT COUNT(*) as cnt FROM DoctorPayout');
    const voucherNumber = `VCH-DOC-2026-${String(countRow.cnt + 1).padStart(4, '0')}`;

    const gross = Number(grossRevenue || 24500.00);
    const facilityFee = Math.round(gross * 0.40 * 100) / 100;
    const doctorGross = gross - facilityFee;
    const whtAmount = Math.round(doctorGross * 0.075 * 100) / 100;
    const netPayable = doctorGross - whtAmount;

    const voucherId = crypto.randomUUID();
    await execute(
      `INSERT INTO DoctorPayout (id, voucherNumber, doctorName, periodMonth, periodYear, consultationsCount, proceduresCount, grossRevenue, facilityFeePct, facilityFeeGhs, doctorGrossGhs, whtTaxPct, whtAmountGhs, netPayableGhs, status, createdAt)
       VALUES (?, ?, ?, 10, 2026, ?, ?, ?, 40.00, ?, ?, 7.50, ?, ?, 'PENDING_APPROVAL', NOW())`,
      [voucherId, voucherNumber, doctorName || 'Dr. E. Narh (OB/GYN)', consultationsCount || 45, proceduresCount || 12, gross, facilityFee, doctorGross, whtAmount, netPayable]
    );

    res.json({ id: voucherId, voucherNumber, netPayableGhs: netPayable });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/doctors/:id/disburse
doctorsRouter.post('/:id/disburse', async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const payout = await queryOne<any>('SELECT * FROM DoctorPayout WHERE id = ?', [id]);
    if (!payout) {
      res.status(404).json({ error: 'Payout not found' });
      return;
    }

    await execute('UPDATE DoctorPayout SET status = "DISBURSED", disbursedAt = NOW() WHERE id = ?', [id]);

    // Auto-post to GL: Expense 5300, WHT 2020-02, Bank 1030-01
    try {
      const [jeCount]: any = await query('SELECT COUNT(*) as cnt FROM JournalEntry');
      const entryNumber = `JE-2026-${String(jeCount.cnt + 1).padStart(5, '0')}`;
      const entryId = crypto.randomUUID();

      const expAcc = await queryOne<any>('SELECT * FROM ChartOfAccount WHERE code = "5300"');
      const whtAcc = await queryOne<any>('SELECT * FROM ChartOfAccount WHERE code = "2020-02"');
      const bankAcc = await queryOne<any>('SELECT * FROM ChartOfAccount WHERE code = "1030-01"');

      if (expAcc && whtAcc && bankAcc) {
        await execute(
          `INSERT INTO JournalEntry (id, entryNumber, entryDate, sourceModule, referenceId, description, totalAmount, createdAt)
           VALUES (?, ?, NOW(), 'DOCTOR_SETTLEMENT', ?, ?, ?, NOW())`,
          [entryId, entryNumber, payout.voucherNumber, `Specialist payout for ${payout.doctorName}`, payout.doctorGrossGhs]
        );

        await execute(
          `INSERT INTO JournalLine (id, journalEntryId, accountId, debit, credit, costCenter, createdAt)
           VALUES (?, ?, ?, ?, 0, 'CLINICAL', NOW()), (?, ?, ?, 0, ?, 'FINANCE', NOW()), (?, ?, ?, 0, ?, 'FINANCE', NOW())`,
          [
            crypto.randomUUID(), entryId, expAcc.id, payout.doctorGrossGhs,
            crypto.randomUUID(), entryId, whtAcc.id, payout.whtAmountGhs,
            crypto.randomUUID(), entryId, bankAcc.id, payout.netPayableGhs,
          ]
        );
      }
    } catch (e) {
      console.error('Doctor GL error:', e);
    }

    res.json({ success: true, status: 'DISBURSED' });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});
