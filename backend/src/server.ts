import express, { Request, Response } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { queryOne } from './db.js';
import { authRouter } from './modules/auth/auth.controller.js';
import { billingRouter } from './modules/billing/billing.controller.js';
import { claimsRouter } from './modules/claims/claims.controller.js';
import { assetsRouter } from './modules/assets/assets.controller.js';
import { ledgerRouter } from './modules/ledger/ledger.controller.js';
import { doctorsRouter } from './modules/doctors/doctors.controller.js';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3050;

app.use(cors({
  origin: '*',
  credentials: true,
}));

app.use(express.json());

// Serve static web portal from public
const publicPath = path.resolve(process.cwd(), 'public');
app.use(express.static(publicPath));

// System Healthcheck
app.get('/api/health', async (_req: Request, res: Response) => {
  try {
    const userCount: any = await queryOne('SELECT COUNT(*) as cnt FROM User');
    const accountsCount: any = await queryOne('SELECT COUNT(*) as cnt FROM ChartOfAccount');
    const assetsCount: any = await queryOne('SELECT COUNT(*) as cnt FROM FixedAsset');

    res.json({
      status: 'UP',
      system: 'Narh-Bita Hospital Financial Management System (HFMS)',
      facility: 'Narh-Bita Hospital, Tema, Ghana',
      database: 'Connected (MariaDB in Docker)',
      metrics: {
        users: userCount?.cnt || 0,
        chartOfAccounts: accountsCount?.cnt || 0,
        fixedAssets: assetsCount?.cnt || 0,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    res.status(500).json({ status: 'DOWN', error: error.message });
  }
});

// Register Modular Routers
app.use('/api/auth', authRouter);
app.use('/api/billing', billingRouter);
app.use('/api/claims', claimsRouter);
app.use('/api/assets', assetsRouter);
app.use('/api/ledger', ledgerRouter);
app.use('/api/doctors', doctorsRouter);

// Fallback to index.html for SPA navigation
app.get('*', (req: Request, res: Response, next) => {
  if (req.path.startsWith('/api')) {
    return next();
  }
  res.sendFile(path.join(publicPath, 'index.html'));
});

// Global Error Handler
app.use((err: any, _req: Request, res: Response, _next: any) => {
  console.error('Unhandled Server Error:', err);
  res.status(500).json({ error: err.message || 'Internal server error' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`🏥 Narh-Bita Hospital Financial System running on port ${PORT}`);
  console.log(`📊 Healthcheck: http://localhost:${PORT}/api/health`);
  console.log(`🌐 Web Portal: http://localhost:${PORT}/`);
});
