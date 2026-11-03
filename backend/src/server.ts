import express, { Request, Response } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { prisma } from './db.js';
import { authRouter } from './modules/auth/auth.controller.js';
import { billingRouter } from './modules/billing/billing.controller.js';
import { claimsRouter } from './modules/claims/claims.controller.js';
import { assetsRouter } from './modules/assets/assets.controller.js';
import { ledgerRouter } from './modules/ledger/ledger.controller.js';
import { doctorsRouter } from './modules/doctors/doctors.controller.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3050;

app.use(cors({
  origin: '*',
  credentials: true,
}));

app.use(express.json());

// Serve static web portal
app.use(express.static(path.join(__dirname, '../public')));

// System Healthcheck
app.get('/api/health', async (_req: Request, res: Response) => {
  try {
    const userCount = await prisma.user.count();
    const accountsCount = await prisma.chartOfAccount.count();
    const assetsCount = await prisma.fixedAsset.count();

    res.json({
      status: 'UP',
      system: 'Narh-Bita Hospital Financial Management System (HFMS)',
      facility: 'Narh-Bita Hospital, Tema, Ghana',
      database: 'Connected (MariaDB in Docker)',
      metrics: {
        users: userCount,
        chartOfAccounts: accountsCount,
        fixedAssets: assetsCount,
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
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

// Global Error Handler
app.use((err: any, _req: Request, res: Response, _next: any) => {
  console.error('Unhandled Server Error:', err);
  res.status(500).json({ error: err.message || 'Internal server error' });
});

app.listen(PORT, () => {
  console.log(`🏥 Narh-Bita Hospital Financial System running on http://localhost:${PORT}`);
  console.log(`📊 Healthcheck: http://localhost:${PORT}/api/health`);
  console.log(`🌐 Web Portal: http://localhost:${PORT}/`);
});
