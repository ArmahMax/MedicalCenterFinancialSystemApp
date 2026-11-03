import { Router, Request, Response } from 'express';
import { prisma } from '../../db.js';
import { ClaimStatus } from '@prisma/client';

export const claimsRouter = Router();

// GET /api/claims/batches
claimsRouter.get('/batches', async (_req: Request, res: Response): Promise<void> => {
  try {
    const batches = await prisma.claimBatch.findMany({
      include: {
        payerScheme: true,
        claims: {
          include: { patient: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json(batches);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/claims/batches/generate
claimsRouter.post('/batches/generate', async (req: Request, res: Response): Promise<void> => {
  try {
    const { payerSchemeCode, month, year } = req.body;
    const scheme = await prisma.payerScheme.findUnique({ where: { code: payerSchemeCode } });
    if (!scheme) {
      res.status(404).json({ error: 'Payer scheme not found' });
      return;
    }

    const batchNumber = `CLM-${scheme.code}-${year}-${String(month).padStart(2, '0')}`;

    // Sample mock claims for the batch
    const patients = await prisma.patient.findMany({
      where: { payerSchemeId: scheme.id },
      take: 5,
    });

    const sampleDiagnoses = [
      { code: 'A09.0', name: 'Other and unspecified gastroenteritis and colitis' },
      { code: 'B54', name: 'Unspecified malaria (Plasmodium falciparum)' },
      { code: 'O80', name: 'Single spontaneous delivery' },
      { code: 'I10', name: 'Essential (primary) hypertension' },
      { code: 'E11.9', name: 'Type 2 diabetes mellitus without complications' },
    ];

    let totalClaimed = 0;
    const claimsToCreate: any[] = [];

    for (let i = 0; i < patients.length; i++) {
      const p = patients[i];
      const diag = sampleDiagnoses[i % sampleDiagnoses.length];
      const amount = Math.floor(Math.random() * 450) + 120;
      totalClaimed += amount;

      claimsToCreate.push({
        claimNumber: `CLM-${Date.now()}-${i + 1}`,
        patientId: p.id,
        payerSchemeId: scheme.id,
        diagnosisCode: diag.code,
        diagnosisName: diag.name,
        totalAmount: amount,
        preAuthCode: scheme.requiresAuth ? `PAC-${Math.floor(100000 + Math.random() * 900000)}` : null,
        status: ClaimStatus.SUBMITTED,
      });
    }

    const batch = await prisma.claimBatch.create({
      data: {
        batchNumber,
        payerSchemeId: scheme.id,
        month: month || 10,
        year: year || 2026,
        claimCount: claimsToCreate.length,
        totalClaimed,
        status: ClaimStatus.SUBMITTED,
        submissionDate: new Date(),
        claims: {
          create: claimsToCreate,
        },
      },
      include: {
        payerScheme: true,
        claims: { include: { patient: true } },
      },
    });

    res.json(batch);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/claims/batches/:id/reconcile (Vetting remittance reconciliation)
claimsRouter.post('/batches/:id/reconcile', async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { approvedAmount, deductions, notes } = req.body;

    const batch = await prisma.claimBatch.findUnique({
      where: { id },
      include: { payerScheme: true, claims: true },
    });

    if (!batch) {
      res.status(404).json({ error: 'Batch not found' });
      return;
    }

    const approved = Number(approvedAmount || (Number(batch.totalClaimed) * 0.88));
    const disallowance = Number(deductions || (Number(batch.totalClaimed) - approved));

    const updatedBatch = await prisma.claimBatch.update({
      where: { id },
      data: {
        totalApproved: approved,
        totalDeductions: disallowance,
        status: ClaimStatus.PAID,
        settlementDate: new Date(),
      },
      include: { payerScheme: true, claims: true },
    });

    // Auto-post Disallowances to General Ledger (GL 6400: NHIS Vetting Disallowances)
    try {
      const entryCount = await prisma.journalEntry.count();
      const entryNumber = `JE-2026-${String(entryCount + 1).padStart(5, '0')}`;

      // Debit: Disallowance Expense (6400)
      const debitAcc = await prisma.chartOfAccount.findUnique({ where: { code: '6400' } });
      // Credit: NHIS/HMO Receivables (1100-01)
      const creditAcc = await prisma.chartOfAccount.findUnique({ where: { code: '1100-01' } });

      if (debitAcc && creditAcc) {
        await prisma.journalEntry.create({
          data: {
            entryNumber,
            sourceModule: 'CLAIMS_RECONCILIATION',
            referenceId: batch.batchNumber,
            description: `Vetting deduction write-off for Batch ${batch.batchNumber} (${batch.payerScheme.name})`,
            totalAmount: disallowance,
            lines: {
              create: [
                { accountId: debitAcc.id, debit: disallowance, credit: 0, costCenter: 'HEALTH_INSURANCE' },
                { accountId: creditAcc.id, debit: 0, credit: disallowance, costCenter: 'HEALTH_INSURANCE' },
              ],
            },
          },
        });
      }
    } catch (e) {
      console.error('Claims GL reconciliation error:', e);
    }

    res.json({
      success: true,
      batch: updatedBatch,
      summary: {
        totalClaimed: batch.totalClaimed,
        approvedAmount: approved,
        disallowanceDeducted: disallowance,
        recoveryRate: `${((approved / Number(batch.totalClaimed)) * 100).toFixed(1)}%`,
        notes,
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});
