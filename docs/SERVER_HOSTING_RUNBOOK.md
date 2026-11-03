# Narh-Bita Hospital Financial Management System (HFMS)
## Server Hosting Runbook & Deployment Guide for IT Operations

---

## 1. System Overview

The **Narh-Bita Hospital Financial Management System (HFMS)** is an integrated healthcare accounting, billing, claims, and fixed asset management platform tailored specifically for private hospitals operating in Ghana.

### Key Capabilities:
- **Cashier POS & Split-Billing:** Multi-tender checkouts (Cash, MTN MoMo, Telecel Cash, Gh-Link POS Cards) with automated split billing between insurance and patient co-pay.
- **National & Private Health Insurance Claims:** NHIS (G-DRG tariff engine), Acacia, Nationwide, Enterprise Health, GLICO, and corporate retainer accounts with vetting deduction reconciliation.
- **Biomedical & Fixed Asset Register (HFMS):** Compliant with ComMed Solutions HFMS specifications, featuring Planned Preventive Maintenance (PPM), calibration logs, automated straight-line depreciation engine, and statutory **FAR-to-General-Ledger (FAR-GL) Reconciliation**.
- **Visiting Specialist Remuneration:** 60/40 procedural revenue splits with automated source deduction of **7.5% GRA Withholding Tax (WHT)** and direct deposit advice.
- **Double-Entry General Ledger:** Real-time posting of all point-of-sale transactions, depreciation runs, and vetting disallowances to the hospital Chart of Accounts.

---

## 2. Server Architecture & Network Ports

| Service Component | Port | Description |
| :--- | :--- | :--- |
| **Web Portal & Financial REST API** | `3050` | Integrated Express / React SPA portal (`http://server-ip:3050`) |
| **MariaDB Hospital Database** | `3308` | Dockerized database container (`nbh_finance_db`) |

---

## 3. Server Deployment Instructions

### Prerequisites on Company Server:
1. **Docker Engine & Docker Compose** (or Docker Desktop) installed.
2. **Git** installed.

### One-Command Deployment:
```bash
# 1. Clone the repository to the server
git clone <repository-url> /opt/narhbita-finance
cd /opt/narhbita-finance

# 2. Configure environment variables (if customizing database passwords)
cp .env.example .env

# 3. Launch with Docker Compose
docker compose up -d

# 4. Verify system health
curl http://localhost:3050/api/health
```

---

## 4. Default Seeded Personas & Access Roles

The system is pre-configured with realistic Narh-Bita Hospital clinical and finance personas:

| Username | Name | Role | Department |
| :--- | :--- | :--- | :--- |
| `nbh.cashier` | Kwame Mensah | Senior Cashier | Cash Office (Till 1) |
| `nbh.finance` | Victoria Mensah | Head of Finance | Finance & Accounts |
| `nbh.claims` | Akosua Boadi | Claims Vetting Officer | Health Insurance Desk |
| `nbh.biomed` | Eng. Kwabena Boateng | Chief Biomedical Engineer | Biomedical Engineering |
| `nbh.admin` | Dr. Emmanuel Addo | Medical Director / Admin | Administration & Governance |
| `nbh.auditor` | Margaret Hamilton | Internal Auditor | Internal Audit & Compliance |
| `nbh.rad` | Dr. Patrick Osei | Head of Radiology | Radiology & Imaging |

*Default System Password for all initial accounts:* `NarhBita2026!`

---

## 5. Automated Accounting Ledger Mapping

Every transaction in the system automatically triggers double-entry postings:
- **Cashier POS Receipt:** 
  - `DEBIT 1010-01` (Cash Desk) or `1020-01` (MTN MoMo Merchant Wallet)
  - `CREDIT 4100` (OPD Revenue) or `4300` (Pharmacy Drug Sales)
- **Depreciation Engine Run:**
  - `DEBIT 6200` (Depreciation Expense)
  - `CREDIT 1510-02` (Accumulated Depreciation - Fixed Assets)
- **Specialist Doctor Settlement:**
  - `DEBIT 5300` (Visiting Specialist Fees)
  - `CREDIT 2020-02` (GRA Withholding Tax Payable - 7.5%)
  - `CREDIT 1030-01` (Bank Direct Deposit / Operating Account)
- **NHIS Vetting Disallowance:**
  - `DEBIT 6400` (NHIS Vetting Disallowance Expense)
  - `CREDIT 1100-01` (Accounts Receivable - NHIA)

---

## 6. Database Backup & Disaster Recovery

To perform a live database backup on the host server:
```bash
docker exec nbh_finance_db mariadb-dump -u narhbita_admin -pNarhBitaSecure2026! narhbita_finance_db > /backups/nbh_finance_backup_$(date +%F).sql
```
