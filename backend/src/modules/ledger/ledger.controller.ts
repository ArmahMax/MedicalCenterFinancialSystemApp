import { Router, Request, Response } from 'express';
import { query } from '../../db.js';

export const ledgerRouter = Router();

// GET /api/ledger/accounts
ledgerRouter.get('/accounts', async (_req: Request, res: Response): Promise<void> => {
  try {
    const accounts = await query('SELECT * FROM ChartOfAccount ORDER BY code ASC');
    res.json(accounts);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/ledger/pnl (Hospital Profit & Loss Statement)
ledgerRouter.get('/pnl', async (_req: Request, res: Response): Promise<void> => {
  try {
    const revenues = await query<any>('SELECT * FROM ChartOfAccount WHERE type = "REVENUE" ORDER BY code ASC');
    const expenses = await query<any>('SELECT * FROM ChartOfAccount WHERE type = "EXPENSE" ORDER BY code ASC');

    const directCosts = expenses.filter((e: any) => e.category === 'DIRECT_COST');
    const operatingExpenses = expenses.filter((e: any) => e.category === 'OPERATING_EXPENSE');

    const totalRevenue = revenues.reduce((s: number, r: any) => s + Number(r.balance), 0);
    const totalDirectCost = directCosts.reduce((s: number, e: any) => s + Number(e.balance), 0);
    const grossProfit = totalRevenue - totalDirectCost;

    const totalOpex = operatingExpenses.reduce((s: number, e: any) => s + Number(e.balance), 0);
    const netProfit = grossProfit - totalOpex;

    res.json({
      revenue: {
        items: revenues.map((r: any) => ({ code: r.code, name: r.name, department: r.department, amount: Number(r.balance) })),
        total: totalRevenue,
      },
      directCostOfCare: {
        items: directCosts.map((c: any) => ({ code: c.code, name: c.name, department: c.department, amount: Number(c.balance) })),
        total: totalDirectCost,
      },
      operatingExpenses: {
        items: operatingExpenses.map((o: any) => ({ code: o.code, name: o.name, department: o.department, amount: Number(o.balance) })),
        total: totalOpex,
      },
      netProfit: {
        amount: netProfit,
        percentage: totalRevenue > 0 ? `${((netProfit / totalRevenue) * 100).toFixed(1)}%` : '0%',
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});
