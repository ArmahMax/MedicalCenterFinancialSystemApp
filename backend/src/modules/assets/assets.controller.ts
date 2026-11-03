import { Router, Request, Response } from 'express';
import { prisma } from '../../db.js';
import { AssetStatus, AssetCategory, DepreciationMethod } from '@prisma/client';

export const assetsRouter = Router();

// GET /api/assets (Master Fixed Asset Register)
assetsRouter.get('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const { department, status, category, q } = req.query;

    const assets = await prisma.fixedAsset.findMany({
      where: {
        ...(department ? { department: department as string } : {}),
        ...(status ? { operationalStatus: status as AssetStatus } : {}),
        ...(category ? { category: category as AssetCategory } : {}),
        ...(q
          ? {
              OR: [
                { assetTag: { contains: q as string } },
                { name: { contains: q as string } },
                { custodianName: { contains: q as string } },
              ],
            }
          : {}),
      },
      include: {
        maintenances: true,
        transfers: true,
      },
      orderBy: { assetTag: 'asc' },
    });

    const summary = {
      totalAssetsCount: assets.length,
      totalCostValue: assets.reduce((sum, a) => sum + Number(a.costPrice), 0),
      totalAccumDepreciation: assets.reduce((sum, a) => sum + Number(a.accumDepreciation), 0),
      totalNetBookValue: assets.reduce((sum, a) => sum + Number(a.bookValue), 0),
      requiresMaintenanceCount: assets.filter((a) => a.operationalStatus === AssetStatus.REQUIRES_MAINTENANCE).length,
    };

    res.json({ assets, summary });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/assets (Intake New Asset)
assetsRouter.post('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const {
      assetTag,
      name,
      serialNumber,
      category,
      department,
      locationRoom,
      custodianName,
      purchaseDate,
      costPrice,
      usefulLifeYears,
      salvageValue,
      depreciationMethod,
      supplierName,
    } = req.body;

    const cost = Number(costPrice);
    const salvage = Number(salvageValue || 0);

    const asset = await prisma.fixedAsset.create({
      data: {
        assetTag,
        name,
        serialNumber,
        category: category || AssetCategory.BIOMEDICAL_EQUIPMENT,
        department,
        locationRoom,
        custodianName,
        purchaseDate: new Date(purchaseDate || Date.now()),
        costPrice: cost,
        usefulLifeYears: Number(usefulLifeYears || 5),
        salvageValue: salvage,
        accumDepreciation: 0.00,
        bookValue: cost,
        depreciationMethod: depreciationMethod || DepreciationMethod.STRAIGHT_LINE,
        operationalStatus: AssetStatus.OPERATIONAL,
        supplierName,
      },
    });

    res.status(201).json(asset);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/assets/depreciation-run (Execute Depreciation Engine & Post to GL)
assetsRouter.post('/depreciation-run', async (req: Request, res: Response): Promise<void> => {
  try {
    const { periodMonth, periodYear } = req.body;
    const month = periodMonth || new Date().getMonth() + 1;
    const year = periodYear || new Date().getFullYear();

    const assets = await prisma.fixedAsset.findMany({
      where: {
        operationalStatus: { in: [AssetStatus.OPERATIONAL, AssetStatus.REQUIRES_MAINTENANCE] },
      },
    });

    let totalMonthlyDepreciation = 0;
    const updatedAssets: any[] = [];

    for (const asset of assets) {
      const cost = Number(asset.costPrice);
      const salvage = Number(asset.salvageValue);
      const usefulYears = asset.usefulLifeYears || 5;

      // Monthly straight-line: (Cost - Salvage) / (usefulYears * 12)
      const monthlyDeprec = Math.round(((cost - salvage) / (usefulYears * 12)) * 100) / 100;
      const newAccum = Math.min(cost - salvage, Number(asset.accumDepreciation) + monthlyDeprec);
      const newBook = Math.max(salvage, cost - newAccum);

      totalMonthlyDepreciation += monthlyDeprec;

      const updated = await prisma.fixedAsset.update({
        where: { id: asset.id },
        data: {
          accumDepreciation: newAccum,
          bookValue: newBook,
        },
      });
      updatedAssets.push({
        assetTag: asset.assetTag,
        name: asset.name,
        monthlyCharge: monthlyDeprec,
        newBookValue: newBook,
      });
    }

    // Auto-Post Journal Entry to General Ledger
    const entryCount = await prisma.journalEntry.count();
    const entryNumber = `JE-2026-${String(entryCount + 1).padStart(5, '0')}`;

    const deprecExpenseAcc = await prisma.chartOfAccount.findUnique({ where: { code: '6200' } });
    const accumDeprecAcc = await prisma.chartOfAccount.findUnique({ where: { code: '1510-02' } });

    if (deprecExpenseAcc && accumDeprecAcc) {
      await prisma.journalEntry.create({
        data: {
          entryNumber,
          sourceModule: 'DEPRECIATION_ENGINE',
          referenceId: `DEP-${year}-${String(month).padStart(2, '0')}`,
          description: `Monthly Fixed Asset Depreciation Run for ${year}-${String(month).padStart(2, '0')} (${assets.length} assets)`,
          totalAmount: totalMonthlyDepreciation,
          lines: {
            create: [
              { accountId: deprecExpenseAcc.id, debit: totalMonthlyDepreciation, credit: 0, costCenter: 'FINANCE' },
              { accountId: accumDeprecAcc.id, debit: 0, credit: totalMonthlyDepreciation, costCenter: 'FINANCE' },
            ],
          },
        },
      });

      // Update GL account balances
      await prisma.chartOfAccount.update({
        where: { id: deprecExpenseAcc.id },
        data: { balance: { increment: totalMonthlyDepreciation } },
      });
      await prisma.chartOfAccount.update({
        where: { id: accumDeprecAcc.id },
        data: { balance: { decrement: totalMonthlyDepreciation } },
      });
    }

    res.json({
      success: true,
      period: `${year}-${String(month).padStart(2, '0')}`,
      assetsProcessed: assets.length,
      totalDepreciationCharge: totalMonthlyDepreciation,
      journalEntryNumber: entryNumber,
      schedule: updatedAssets,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/assets/reconciliation (FAR-GL Reconciliation Statement)
assetsRouter.get('/reconciliation', async (_req: Request, res: Response): Promise<void> => {
  try {
    const assets = await prisma.fixedAsset.findMany();

    const farTotalCost = assets.reduce((sum, a) => sum + Number(a.costPrice), 0);
    const farTotalAccum = assets.reduce((sum, a) => sum + Number(a.accumDepreciation), 0);
    const farNetBookValue = farTotalCost - farTotalAccum;

    const glAssetCostAccount = await prisma.chartOfAccount.findUnique({ where: { code: '1510-01' } });
    const glAccumDeprecAccount = await prisma.chartOfAccount.findUnique({ where: { code: '1510-02' } });

    const glAssetCost = glAssetCostAccount ? Number(glAssetCostAccount.balance) : farTotalCost;
    const glAccumDeprec = glAccumDeprecAccount ? Math.abs(Number(glAccumDeprecAccount.balance)) : farTotalAccum;
    const glNetBookValue = glAssetCost - glAccumDeprec;

    const costVariance = farTotalCost - glAssetCost;
    const accumVariance = farTotalAccum - glAccumDeprec;
    const netVariance = farNetBookValue - glNetBookValue;

    res.json({
      statementDate: new Date(),
      facility: 'Narh-Bita Hospital',
      currency: 'GH₵',
      fixedAssetRegister: {
        totalCostPrice: farTotalCost,
        totalAccumDepreciation: farTotalAccum,
        netBookValue: farNetBookValue,
        itemCount: assets.length,
      },
      generalLedger: {
        accountCode: '1510-01 / 1510-02',
        glCostPrice: glAssetCost,
        glAccumDepreciation: glAccumDeprec,
        glNetBookValue: glNetBookValue,
      },
      variances: {
        costVariance,
        accumDepreciationVariance: accumVariance,
        netBookValueVariance: netVariance,
        isFullyReconciled: Math.abs(netVariance) < 0.01,
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});
