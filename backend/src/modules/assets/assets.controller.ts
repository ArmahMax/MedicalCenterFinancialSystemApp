import { Router, Request, Response } from 'express';
import { query, queryOne, execute } from '../../db.js';
import crypto from 'crypto';

export const assetsRouter = Router();

// GET /api/assets
assetsRouter.get('/', async (_req: Request, res: Response): Promise<void> => {
  try {
    const assets = await query('SELECT * FROM FixedAsset ORDER BY assetTag ASC');
    const summary = {
      totalAssetsCount: assets.length,
      totalCostValue: assets.reduce((sum: number, a: any) => sum + Number(a.costPrice), 0),
      totalAccumDepreciation: assets.reduce((sum: number, a: any) => sum + Number(a.accumDepreciation), 0),
      totalNetBookValue: assets.reduce((sum: number, a: any) => sum + Number(a.bookValue), 0),
    };
    res.json({ assets, summary });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/assets/depreciation-run
assetsRouter.post('/depreciation-run', async (_req: Request, res: Response): Promise<void> => {
  try {
    const assets = await query<any>('SELECT * FROM FixedAsset WHERE operationalStatus IN ("OPERATIONAL", "REQUIRES_MAINTENANCE")');
    let totalMonthlyDepreciation = 0;

    for (const a of assets) {
      const cost = Number(a.costPrice);
      const salvage = Number(a.salvageValue);
      const usefulYears = a.usefulLifeYears || 5;
      const monthlyCharge = Math.round(((cost - salvage) / (usefulYears * 12)) * 100) / 100;
      const newAccum = Math.min(cost - salvage, Number(a.accumDepreciation) + monthlyCharge);
      const newBook = Math.max(salvage, cost - newAccum);

      totalMonthlyDepreciation += monthlyCharge;

      await execute('UPDATE FixedAsset SET accumDepreciation = ?, bookValue = ? WHERE id = ?', [newAccum, newBook, a.id]);
    }

    // Auto-post to GL 6200 and 1510-02
    const [jeCount]: any = await query('SELECT COUNT(*) as cnt FROM JournalEntry');
    const entryNumber = `JE-2026-${String(jeCount.cnt + 1).padStart(5, '0')}`;
    const entryId = crypto.randomUUID();

    const deprecAcc = await queryOne<any>('SELECT * FROM ChartOfAccount WHERE code = "6200"');
    const accumAcc = await queryOne<any>('SELECT * FROM ChartOfAccount WHERE code = "1510-02"');

    if (deprecAcc && accumAcc) {
      await execute(
        `INSERT INTO JournalEntry (id, entryNumber, entryDate, sourceModule, referenceId, description, totalAmount, createdAt)
         VALUES (?, ?, NOW(), 'DEPRECIATION_ENGINE', 'DEP-2026-10', 'Monthly Depreciation Run', ?, NOW())`,
        [entryId, entryNumber, totalMonthlyDepreciation]
      );

      await execute(
        `INSERT INTO JournalLine (id, journalEntryId, accountId, debit, credit, costCenter, createdAt)
         VALUES (?, ?, ?, ?, 0, 'FINANCE', NOW()), (?, ?, ?, 0, ?, 'FINANCE', NOW())`,
        [crypto.randomUUID(), entryId, deprecAcc.id, totalMonthlyDepreciation, crypto.randomUUID(), entryId, accumAcc.id, totalMonthlyDepreciation]
      );

      await execute('UPDATE ChartOfAccount SET balance = balance + ? WHERE id = ?', [totalMonthlyDepreciation, deprecAcc.id]);
      await execute('UPDATE ChartOfAccount SET balance = balance - ? WHERE id = ?', [totalMonthlyDepreciation, accumAcc.id]);
    }

    res.json({
      success: true,
      totalDepreciationCharge: totalMonthlyDepreciation,
      journalEntryNumber: entryNumber,
      assetsProcessed: assets.length,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/assets/reconciliation (FAR-GL Reconciliation)
assetsRouter.get('/reconciliation', async (_req: Request, res: Response): Promise<void> => {
  try {
    const assets = await query<any>('SELECT * FROM FixedAsset');
    const farCost = assets.reduce((sum: number, a: any) => sum + Number(a.costPrice), 0);
    const farAccum = assets.reduce((sum: number, a: any) => sum + Number(a.accumDepreciation), 0);
    const farNBV = farCost - farAccum;

    const glCostAcc = await queryOne<any>('SELECT * FROM ChartOfAccount WHERE code = "1510-01"');
    const glAccumAcc = await queryOne<any>('SELECT * FROM ChartOfAccount WHERE code = "1510-02"');

    const glCost = glCostAcc ? Number(glCostAcc.balance) : farCost;
    const glAccum = glAccumAcc ? Math.abs(Number(glAccumAcc.balance)) : farAccum;
    const glNBV = glCost - glAccum;
    const netVariance = farNBV - glNBV;

    res.json({
      fixedAssetRegister: { totalCostPrice: farCost, totalAccumDepreciation: farAccum, netBookValue: farNBV },
      generalLedger: { glCostPrice: glCost, glAccumDepreciation: glAccum, glNetBookValue: glNBV },
      variances: { netBookValueVariance: netVariance, isFullyReconciled: Math.abs(netVariance) < 0.01 },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});
