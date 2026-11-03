import { Router, Request, Response } from 'express';
import { prisma } from '../../db.js';

export const ledgerRouter = Router();

// GET /api/ledger/accounts
ledgerRouter.get('/accounts', async (_req: Request, res: Response): Promise<void> => {
  try {
    const accounts = await prisma.chartOfAccount.findMany({
      orderBy: { code: 'asc' },
    });
    res.json(accounts);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/ledger/entries
ledgerRouter.get('/entries', async (_req: Request, res: Response): Promise<void> => {
  try {
    const entries = await prisma.journalEntry.findMany({
      include: {
        lines: {
          include: { account: true },
        },
      },
      take: 50,
      orderBy: { createdAt: 'desc' },
    });
    res.json(entries);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/ledger/trial-balance
ledgerRouter.get('/trial-balance', async (_req: Request, res: Response): Promise<void> => {
  try {
    const accounts = await prisma.chartOfAccount.findMany({
      orderBy: { code: 'asc' },
    });

    let totalDebits = 0;
    let totalCredits = 0;

    const rows = accounts.map((acc) => {
      const bal = Number(acc.balance);
      let debit = 0;
      let credit = 0;

      // Assets and Expenses normally have debit balances
      if (acc.type === 'ASSET' || acc.type === 'EXPENSE') {
        if (bal >= 0) debit = bal;
        else credit = Math.abs(bal);
      } else {
        // Liabilities, Equity, and Revenue normally have credit balances
        if (bal >= 0) credit = bal;
        else debit = Math.abs(bal);
      }

      totalDebits += debit;
      totalCredits += credit;

      return {
        code: acc.code,
        name: acc.name,
        type: acc.type,
        category: acc.category,
        debit,
        credit,
      };
    });

    res.json({
      asOfDate: new Date(),
      facility: 'Narh-Bita Hospital',
      currency: 'GH₵',
      rows,
      totals: {
        totalDebits: Math.round(totalDebits * 100) / 100,
        totalCredits: Math.round(totalCredits * 100) / 100,
        isBalanced: Math.abs(totalDebits - totalCredits) < 0.01,
        difference: Math.round((totalDebits - totalCredits) * 100) / 100,
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/ledger/pnl (Hospital Profit & Loss Statement by Department)
ledgerRouter.get('/pnl', async (_req: Request, res: Response): Promise<void> => {
  try {
    const revenues = await prisma.chartOfAccount.findMany({
      where: { type: 'REVENUE' },
      orderBy: { code: 'asc' },
    });

    const expenses = await prisma.chartOfAccount.findMany({
      where: { type: 'EXPENSE' },
      orderBy: { code: 'asc' },
    });

    const directCosts = expenses.filter((e) => e.category === 'DIRECT_COST');
    const operatingExpenses = expenses.filter((e) => e.category === 'OPERATING_EXPENSE');

    const totalRevenue = revenues.reduce((s, r) => s + Number(r.balance), 0);
    const totalDirectCost = directCosts.reduce((s, e) => s + Number(e.balance), 0);
    const grossProfit = totalRevenue - totalDirectCost;

    const totalOpex = operatingExpenses.reduce((s, e) => s + Number(e.balance), 0);
    const netOperatingIncome = grossProfit - totalOpex;

    res.json({
      reportingPeriod: 'Financial Year 2026 to Date',
      facility: 'Narh-Bita Hospital',
      currency: 'GH₵',
      revenue: {
        items: revenues.map((r) => ({ code: r.code, name: r.name, department: r.department, amount: Number(r.balance) })),
        total: totalRevenue,
      },
      directCostOfCare: {
        items: directCosts.map((c) => ({ code: c.code, name: c.name, department: c.department, amount: Number(c.balance) })),
        total: totalDirectCost,
      },
      grossMargin: {
        amount: grossProfit,
        percentage: totalRevenue > 0 ? `${((grossProfit / totalRevenue) * 100).toFixed(1)}%` : '0%',
      },
      operatingExpenses: {
        items: operatingExpenses.map((o) => ({ code: o.code, name: o.name, department: o.department, amount: Number(o.balance) })),
        total: totalOpex,
      },
      netProfit: {
        amount: netOperatingIncome,
        percentage: totalRevenue > 0 ? `${((netOperatingIncome / totalRevenue) * 100).toFixed(1)}%` : '0%',
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});
