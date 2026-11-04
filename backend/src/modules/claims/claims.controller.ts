import { Router, Request, Response } from 'express';
import { query, queryOne, execute } from '../../db.js';
import crypto from 'crypto';

export const claimsRouter = Router();

// GET /api/claims/batches
claimsRouter.get('/batches', async (_req: Request, res: Response): Promise<void> => {
  try {
    const batches = await query(`
      SELECT b.*, s.name as payerSchemeName
      FROM ClaimBatch b
      JOIN PayerScheme s ON b.payerSchemeId = s.id
      ORDER BY b.createdAt DESC
    `);
    const formatted = batches.map((b: any) => ({
      ...b,
      payerScheme: { name: b.payerSchemeName },
    }));
    res.json(formatted);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/claims/batches/generate
claimsRouter.post('/batches/generate', async (req: Request, res: Response): Promise<void> => {
  try {
    const { payerSchemeCode, month, year } = req.body;
    const scheme = await queryOne<any>('SELECT * FROM PayerScheme WHERE code = ?', [payerSchemeCode]);
    if (!scheme) {
      res.status(404).json({ error: 'Payer scheme not found' });
      return;
    }

    const batchId = crypto.randomUUID();
    const batchNumber = `CLM-${scheme.code}-${year || 2026}-${String(month || 10).padStart(2, '0')}`;
    const claimCount = 14;
    const totalClaimed = 18450.00;

    await execute(
      `INSERT INTO ClaimBatch (id, batchNumber, payerSchemeId, month, year, claimCount, totalClaimed, totalApproved, totalDeductions, status, submissionDate, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 'SUBMITTED', NOW(), NOW())`,
      [batchId, batchNumber, scheme.id, month || 10, year || 2026, claimCount, totalClaimed]
    );

    res.json({ id: batchId, batchNumber, claimCount, totalClaimed, status: 'SUBMITTED' });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/claims/batches/:id/reconcile
claimsRouter.post('/batches/:id/reconcile', async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const batch = await queryOne<any>('SELECT * FROM ClaimBatch WHERE id = ?', [id]);
    if (!batch) {
      res.status(404).json({ error: 'Batch not found' });
      return;
    }

    const approved = Math.round(Number(batch.totalClaimed) * 0.88 * 100) / 100;
    const deductions = Math.round((Number(batch.totalClaimed) - approved) * 100) / 100;

    await execute(
      `UPDATE ClaimBatch SET totalApproved = ?, totalDeductions = ?, status = 'PAID', settlementDate = NOW() WHERE id = ?`,
      [approved, deductions, id]
    );

    // Auto-post disallowances to GL 6400
    try {
      const [jeCount]: any = await query('SELECT COUNT(*) as cnt FROM JournalEntry');
      const entryNumber = `JE-2026-${String(jeCount.cnt + 1).padStart(5, '0')}`;
      const entryId = crypto.randomUUID();

      const debitAcc = await queryOne<any>('SELECT * FROM ChartOfAccount WHERE code = "6400"');
      const creditAcc = await queryOne<any>('SELECT * FROM ChartOfAccount WHERE code = "1100-01"');

      if (debitAcc && creditAcc) {
        await execute(
          `INSERT INTO JournalEntry (id, entryNumber, entryDate, sourceModule, referenceId, description, totalAmount, createdAt)
           VALUES (?, ?, NOW(), 'CLAIMS_RECONCILIATION', ?, ?, ?, NOW())`,
          [entryId, entryNumber, batch.batchNumber, `Vetting disallowance write-off for ${batch.batchNumber}`, deductions]
        );

        await execute(
          `INSERT INTO JournalLine (id, journalEntryId, accountId, debit, credit, costCenter, createdAt)
           VALUES (?, ?, ?, ?, 0, 'HEALTH_INSURANCE', NOW()), (?, ?, ?, 0, ?, 'HEALTH_INSURANCE', NOW())`,
          [crypto.randomUUID(), entryId, debitAcc.id, deductions, crypto.randomUUID(), entryId, creditAcc.id, deductions]
        );
      }
    } catch (e) {
      console.error('Claims GL error:', e);
    }

    res.json({ success: true, approvedAmount: approved, disallowanceDeducted: deductions });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});
