import { PrismaClient, UserRole, AccountType, PayerType, ServiceCategory, PaymentMethod, BillStatus, AssetCategory, AssetStatus, DepreciationMethod } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding Narh-Bita Hospital Financial Management System...');

  // 1. Seed Users & Personas
  const defaultPassword = await bcrypt.hash('NarhBita2026!', 10);

  const usersData = [
    { username: 'nbh.admin', email: 'admin@narhbita.com.gh', fullName: 'Dr. Emmanuel Addo', role: UserRole.MEDICAL_DIRECTOR, department: 'ADMINISTRATION' },
    { username: 'nbh.finance', email: 'finance@narhbita.com.gh', fullName: 'Victoria Mensah', role: UserRole.FINANCE_HEAD, department: 'FINANCE' },
    { username: 'nbh.cashier', email: 'cashier@narhbita.com.gh', fullName: 'Kwame Mensah', role: UserRole.CASHIER, department: 'CASH_OFFICE' },
    { username: 'nbh.claims', email: 'claims@narhbita.com.gh', fullName: 'Akosua Boadi', role: UserRole.CLAIMS_OFFICER, department: 'HEALTH_INSURANCE' },
    { username: 'nbh.stores', email: 'stores@narhbita.com.gh', fullName: 'Samuel Darko', role: UserRole.STORES_CONTROLLER, department: 'CENTRAL_STORES' },
    { username: 'nbh.biomed', email: 'biomed@narhbita.com.gh', fullName: 'Eng. Kwabena Boateng', role: UserRole.BIOMED_ENGINEER, department: 'BIOMEDICAL_ENGINEERING' },
    { username: 'nbh.auditor', email: 'auditor@narhbita.com.gh', fullName: 'Margaret Hamilton', role: UserRole.INTERNAL_AUDITOR, department: 'INTERNAL_AUDIT' },
    { username: 'nbh.rad', email: 'rad@narhbita.com.gh', fullName: 'Dr. Patrick Osei', role: UserRole.DEPARTMENT_HEAD, department: 'RADIOLOGY' },
  ];

  for (const u of usersData) {
    await prisma.user.upsert({
      where: { username: u.username },
      update: {
        passwordHash: defaultPassword,
        fullName: u.fullName,
        email: u.email,
        role: u.role,
        department: u.department,
      },
      create: {
        ...u,
        passwordHash: defaultPassword,
      },
    });
  }
  console.log('✅ Users & personas seeded');

  // 2. Seed Chart of Accounts
  const accountsData = [
    // Current Assets (1000 - 1499)
    { code: '1010-01', name: 'Main Cash Desk 1 (Till 1)', type: AccountType.ASSET, category: 'CURRENT_ASSET', department: 'CASH_OFFICE', balance: 14500.00 },
    { code: '1010-02', name: 'Pharmacy Cash Desk (Till 2)', type: AccountType.ASSET, category: 'CURRENT_ASSET', department: 'PHARMACY', balance: 8200.00 },
    { code: '1020-01', name: 'MTN Mobile Money Merchant Wallet', type: AccountType.ASSET, category: 'CURRENT_ASSET', department: 'FINANCE', balance: 64500.00 },
    { code: '1020-02', name: 'Telecel Cash Merchant Wallet', type: AccountType.ASSET, category: 'CURRENT_ASSET', department: 'FINANCE', balance: 19800.00 },
    { code: '1030-01', name: 'GCB Bank - Hospital Operating A/C', type: AccountType.ASSET, category: 'CURRENT_ASSET', department: 'FINANCE', balance: 342000.00 },
    { code: '1030-02', name: 'Stanbic Bank - NHIS Collections A/C', type: AccountType.ASSET, category: 'CURRENT_ASSET', department: 'FINANCE', balance: 185000.00 },
    { code: '1100-01', name: 'Accounts Receivable - NHIS (NHIA)', type: AccountType.ASSET, category: 'CURRENT_ASSET', department: 'HEALTH_INSURANCE', balance: 284000.00 },
    { code: '1100-02', name: 'Accounts Receivable - Private HMOs', type: AccountType.ASSET, category: 'CURRENT_ASSET', department: 'HEALTH_INSURANCE', balance: 142000.00 },
    { code: '1100-03', name: 'Accounts Receivable - Corporate Retainers', type: AccountType.ASSET, category: 'CURRENT_ASSET', department: 'FINANCE', balance: 78000.00 },
    { code: '1200-01', name: 'Pharmacy Inventory Asset', type: AccountType.ASSET, category: 'CURRENT_ASSET', department: 'PHARMACY', balance: 215000.00 },
    { code: '1200-02', name: 'Laboratory Reagents Inventory Asset', type: AccountType.ASSET, category: 'CURRENT_ASSET', department: 'LABORATORY', balance: 68000.00 },

    // Fixed Assets & Contra Assets (1500 - 1999)
    { code: '1510-01', name: 'Biomedical & Clinical Equipment Cost', type: AccountType.ASSET, category: 'FIXED_ASSET', department: 'BIOMEDICAL', balance: 1250000.00 },
    { code: '1510-02', name: 'Accum. Deprec. - Biomedical Equipment', type: AccountType.ASSET, category: 'CONTRA_ASSET', department: 'FINANCE', balance: -312500.00 },
    { code: '1520-01', name: 'Plant, Machinery & Generators Cost', type: AccountType.ASSET, category: 'FIXED_ASSET', department: 'MAINTENANCE', balance: 480000.00 },
    { code: '1520-02', name: 'Accum. Deprec. - Plant & Machinery', type: AccountType.ASSET, category: 'CONTRA_ASSET', department: 'FINANCE', balance: -96000.00 },
    { code: '1530-01', name: 'Hospital Ambulances & Vehicles Cost', type: AccountType.ASSET, category: 'FIXED_ASSET', department: 'TRANSPORT', balance: 320000.00 },

    // Current Liabilities (2000 - 2499)
    { code: '2010-01', name: 'Accounts Payable - Pharmaceutical Suppliers', type: AccountType.LIABILITY, category: 'CURRENT_LIABILITY', department: 'FINANCE', balance: 94000.00 },
    { code: '2020-01', name: 'GRA Withholding Tax Payable (3% Goods)', type: AccountType.LIABILITY, category: 'CURRENT_LIABILITY', department: 'FINANCE', balance: 8400.00 },
    { code: '2020-02', name: 'GRA Withholding Tax Payable (7.5% Specialists)', type: AccountType.LIABILITY, category: 'CURRENT_LIABILITY', department: 'FINANCE', balance: 14200.00 },
    { code: '2030-01', name: 'SSNIT Tier 1 Contribution Payable', type: AccountType.LIABILITY, category: 'CURRENT_LIABILITY', department: 'FINANCE', balance: 36000.00 },
    { code: '2030-02', name: 'Tier 2 Occupational Pension Payable', type: AccountType.LIABILITY, category: 'CURRENT_LIABILITY', department: 'FINANCE', balance: 13500.00 },

    // Operating Revenues (4000 - 4999)
    { code: '4100', name: 'Outpatient Consultation Revenue', type: AccountType.REVENUE, category: 'OPERATING_REVENUE', department: 'OPD', balance: 184000.00 },
    { code: '4200', name: 'Inpatient Bed & Ward Care Revenue', type: AccountType.REVENUE, category: 'OPERATING_REVENUE', department: 'WARDS', balance: 128000.00 },
    { code: '4300', name: 'Dispensary Pharmacy Drug Sales', type: AccountType.REVENUE, category: 'OPERATING_REVENUE', department: 'PHARMACY', balance: 312000.00 },
    { code: '4400', name: 'Laboratory Diagnostics Revenue', type: AccountType.REVENUE, category: 'OPERATING_REVENUE', department: 'LABORATORY', balance: 145000.00 },
    { code: '4500', name: 'Radiology & Imaging Revenue', type: AccountType.REVENUE, category: 'OPERATING_REVENUE', department: 'RADIOLOGY', balance: 168000.00 },
    { code: '4600', name: 'Surgical Theatre & Anaesthesia Revenue', type: AccountType.REVENUE, category: 'OPERATING_REVENUE', department: 'THEATRE', balance: 245000.00 },

    // Direct Cost of Services / COGS (5000 - 5999)
    { code: '5100', name: 'Pharmacy Drugs Cost of Goods Sold (COGS)', type: AccountType.EXPENSE, category: 'DIRECT_COST', department: 'PHARMACY', balance: 156000.00 },
    { code: '5200', name: 'Laboratory Reagents & Consumables Cost', type: AccountType.EXPENSE, category: 'DIRECT_COST', department: 'LABORATORY', balance: 42000.00 },
    { code: '5300', name: 'Visiting Specialist & Locum Doctor Fees', type: AccountType.EXPENSE, category: 'DIRECT_COST', department: 'CLINICAL', balance: 88000.00 },
    { code: '5400', name: 'Medical Oxygen & Cylinder Refills', type: AccountType.EXPENSE, category: 'DIRECT_COST', department: 'THEATRE', balance: 14500.00 },

    // Operating Expenses (6000 - 6999)
    { code: '6100', name: 'Hospital Staff Salaries & Allowances', type: AccountType.EXPENSE, category: 'OPERATING_EXPENSE', department: 'ADMINISTRATION', balance: 210000.00 },
    { code: '6200', name: 'Depreciation Expense - Biomedical & Assets', type: AccountType.EXPENSE, category: 'OPERATING_EXPENSE', department: 'FINANCE', balance: 45000.00 },
    { code: '6300', name: 'Electricity (ECG) & Generator Diesel Power', type: AccountType.EXPENSE, category: 'OPERATING_EXPENSE', department: 'MAINTENANCE', balance: 52000.00 },
    { code: '6400', name: 'NHIS Vetting Disallowances & Deductions', type: AccountType.EXPENSE, category: 'OPERATING_EXPENSE', department: 'HEALTH_INSURANCE', balance: 18500.00 },
  ];

  for (const acc of accountsData) {
    await prisma.chartOfAccount.upsert({
      where: { code: acc.code },
      update: {},
      create: acc,
    });
  }
  console.log('✅ Chart of Accounts seeded (Ghanaian Hospital Structure)');

  // 3. Seed Payer Schemes
  const schemes = [
    { code: 'CASH', name: 'Cash / Self-Paying Patient', type: PayerType.SELF_PAY, creditDays: 0, requiresAuth: false },
    { code: 'NHIS', name: 'National Health Insurance Scheme (NHIS)', type: PayerType.NHIS, creditDays: 90, requiresAuth: false },
    { code: 'ACACIA', name: 'Acacia Health Insurance', type: PayerType.PMHIS, creditDays: 30, requiresAuth: true },
    { code: 'NATIONWIDE', name: 'Nationwide Medical Insurance', type: PayerType.PMHIS, creditDays: 30, requiresAuth: true },
    { code: 'ENTERPRISE', name: 'Enterprise Health', type: PayerType.PMHIS, creditDays: 30, requiresAuth: true },
    { code: 'GLICO', name: 'GLICO Healthcare', type: PayerType.PMHIS, creditDays: 30, requiresAuth: true },
    { code: 'TEMA_PORT_CORP', name: 'Ghana Ports & Harbours Authority (GPHA Retainer)', type: PayerType.CORPORATE, creditDays: 45, requiresAuth: false },
  ];

  const createdSchemes: Record<string, string> = {};
  for (const s of schemes) {
    const sc = await prisma.payerScheme.upsert({
      where: { code: s.code },
      update: {},
      create: s,
    });
    createdSchemes[s.code] = sc.id;
  }
  console.log('✅ Payer Schemes seeded');

  // 4. Seed Standard Medical Tariffs
  const tariffsData = [
    { code: 'CON-001', name: 'General OPD Medical Consultation', category: ServiceCategory.CONSULTATION, cashPrice: 80.00, nhisTariff: 45.00, hmoTariff: 80.00, doctorSharePct: 0.00 },
    { code: 'CON-002', name: 'Specialist OB/GYN Consultation', category: ServiceCategory.CONSULTATION, cashPrice: 200.00, nhisTariff: 90.00, hmoTariff: 200.00, doctorSharePct: 60.00 },
    { code: 'CON-003', name: 'Specialist Paediatric Consultation', category: ServiceCategory.CONSULTATION, cashPrice: 180.00, nhisTariff: 85.00, hmoTariff: 180.00, doctorSharePct: 60.00 },
    { code: 'LAB-001', name: 'Full Blood Count (FBC with 5-Part Diff)', category: ServiceCategory.LABORATORY, cashPrice: 95.00, nhisTariff: 40.00, hmoTariff: 95.00, doctorSharePct: 0.00 },
    { code: 'LAB-002', name: 'Malaria Rapid Diagnostic Test (RDT) & Blood Film', category: ServiceCategory.LABORATORY, cashPrice: 45.00, nhisTariff: 20.00, hmoTariff: 45.00, doctorSharePct: 0.00 },
    { code: 'LAB-003', name: 'Lipid Profile & Liver Function Test (LFT)', category: ServiceCategory.LABORATORY, cashPrice: 160.00, nhisTariff: 65.00, hmoTariff: 160.00, doctorSharePct: 0.00 },
    { code: 'RAD-001', name: 'Pelvic & Obstetric Ultrasound Scan', category: ServiceCategory.RADIOLOGY, cashPrice: 180.00, nhisTariff: 80.00, hmoTariff: 180.00, doctorSharePct: 40.00 },
    { code: 'RAD-002', name: 'Digital Chest X-Ray (PA View)', category: ServiceCategory.RADIOLOGY, cashPrice: 150.00, nhisTariff: 70.00, hmoTariff: 150.00, doctorSharePct: 30.00 },
    { code: 'SUR-001', name: 'Emergency Caesarean Section (CS)', category: ServiceCategory.SURGERY_THEATRE, cashPrice: 4500.00, nhisTariff: 1800.00, hmoTariff: 4500.00, doctorSharePct: 50.00 },
    { code: 'SUR-002', name: 'Appendectomy (Open Surgical)', category: ServiceCategory.SURGERY_THEATRE, cashPrice: 3200.00, nhisTariff: 1400.00, hmoTariff: 3200.00, doctorSharePct: 50.00 },
    { code: 'WRD-001', name: 'General Ward Bed Fee (Per 24hr)', category: ServiceCategory.WARD_ACCOMMODATION, cashPrice: 150.00, nhisTariff: 60.00, hmoTariff: 150.00, doctorSharePct: 0.00 },
    { code: 'WRD-002', name: 'Executive Private Suite (Per 24hr)', category: ServiceCategory.WARD_ACCOMMODATION, cashPrice: 450.00, nhisTariff: 60.00, hmoTariff: 450.00, doctorSharePct: 0.00 },
  ];

  for (const t of tariffsData) {
    await prisma.tariff.upsert({
      where: { code: t.code },
      update: {},
      create: t,
    });
  }
  console.log('✅ Standard Medical Tariffs seeded');

  // 5. Seed Pharmacy Inventory (with Batches for FEFO)
  const drugs = [
    {
      code: 'PHA-AMOX-500',
      brandName: 'Amoxil 500mg Capsules',
      genericName: 'Amoxicillin Trihydrate',
      dosageForm: 'CAPSULE',
      reorderLevel: 100,
      totalStock: 350,
      batches: [
        { batchNumber: 'BAT-AMX-2026A', expiryDate: new Date('2026-12-31'), quantityIn: 200, quantityLeft: 150, unitCostGhs: 1.20, unitPriceGhs: 2.50, supplierName: 'Ernest Chemists Ltd' },
        { batchNumber: 'BAT-AMX-2027B', expiryDate: new Date('2027-08-31'), quantityIn: 200, quantityLeft: 200, unitCostGhs: 1.30, unitPriceGhs: 2.50, supplierName: 'Tobinco Pharmaceuticals' },
      ],
    },
    {
      code: 'PHA-COAR-TAB',
      brandName: 'Coartem 80/480mg (Dispersible)',
      genericName: 'Artemether + Lumefantrine',
      dosageForm: 'TABLET',
      reorderLevel: 80,
      totalStock: 190,
      batches: [
        { batchNumber: 'BAT-COA-2026X', expiryDate: new Date('2026-11-30'), quantityIn: 100, quantityLeft: 40, unitCostGhs: 18.00, unitPriceGhs: 35.00, supplierName: 'Kinapharma Ltd' },
        { batchNumber: 'BAT-COA-2027A', expiryDate: new Date('2027-05-15'), quantityIn: 150, quantityLeft: 150, unitCostGhs: 18.50, unitPriceGhs: 35.00, supplierName: 'Kinapharma Ltd' },
      ],
    },
    {
      code: 'PHA-CEFU-500',
      brandName: 'Zinnat 500mg Tablets',
      genericName: 'Cefuroxime Axetil',
      dosageForm: 'TABLET',
      reorderLevel: 50,
      totalStock: 120,
      batches: [
        { batchNumber: 'BAT-CEF-2027C', expiryDate: new Date('2027-04-30'), quantityIn: 150, quantityLeft: 120, unitCostGhs: 6.00, unitPriceGhs: 12.00, supplierName: 'Ernest Chemists Ltd' },
      ],
    },
    {
      code: 'PHA-NS-500ML',
      brandName: 'Normal Saline 0.9% IV (500ml)',
      genericName: 'Sodium Chloride IV Infusion',
      dosageForm: 'INFUSION',
      reorderLevel: 150,
      totalStock: 280,
      batches: [
        { batchNumber: 'BAT-SAL-2027D', expiryDate: new Date('2027-10-31'), quantityIn: 300, quantityLeft: 280, unitCostGhs: 8.00, unitPriceGhs: 16.00, supplierName: 'Atlantic LifeSciences Ltd' },
      ],
    },
  ];

  for (const d of drugs) {
    const drugItem = await prisma.drugItem.upsert({
      where: { code: d.code },
      update: {},
      create: {
        code: d.code,
        brandName: d.brandName,
        genericName: d.genericName,
        dosageForm: d.dosageForm,
        reorderLevel: d.reorderLevel,
        totalStock: d.totalStock,
      },
    });

    for (const b of d.batches) {
      await prisma.drugBatch.create({
        data: {
          drugItemId: drugItem.id,
          batchNumber: b.batchNumber,
          expiryDate: b.expiryDate,
          quantityIn: b.quantityIn,
          quantityLeft: b.quantityLeft,
          unitCostGhs: b.unitCostGhs,
          unitPriceGhs: b.unitPriceGhs,
          supplierName: b.supplierName,
        },
      });
    }
  }
  console.log('✅ Pharmacy Inventory & FEFO Batches seeded');

  // 6. Seed Sample Patients
  const patientsData = [
    { folderNumber: 'NBH-2026-0042', fullName: 'Nana Ama Osei', dateOfBirth: new Date('1989-06-14'), gender: 'FEMALE', phoneNumber: '0244123456', payerSchemeId: createdSchemes['ACACIA'], policyNumber: 'ACA-8942-01', ghanaCardNumber: 'GHA-718293041-9' },
    { folderNumber: 'NBH-2026-0089', fullName: 'Kofi Mensah Boateng', dateOfBirth: new Date('1976-11-23'), gender: 'MALE', phoneNumber: '0208987654', payerSchemeId: createdSchemes['NHIS'], policyNumber: 'NHIS-38492019', ghanaCardNumber: 'GHA-509283921-3' },
    { folderNumber: 'NBH-2026-0125', fullName: 'Esi Mansa Quaye', dateOfBirth: new Date('1995-02-18'), gender: 'FEMALE', phoneNumber: '0559123890', payerSchemeId: createdSchemes['CASH'], policyNumber: null, ghanaCardNumber: 'GHA-629103948-1' },
    { folderNumber: 'NBH-2026-0177', fullName: 'Captain Kwesi Appiah', dateOfBirth: new Date('1968-08-30'), gender: 'MALE', phoneNumber: '0243456789', payerSchemeId: createdSchemes['TEMA_PORT_CORP'], policyNumber: 'GPHA-EMP-4019', corporateName: 'Ghana Ports & Harbours Authority', ghanaCardNumber: 'GHA-409182736-5' },
  ];

  for (const p of patientsData) {
    await prisma.patient.upsert({
      where: { folderNumber: p.folderNumber },
      update: {},
      create: p,
    });
  }
  console.log('✅ Patients seeded');

  // 7. Seed Fixed Assets (Matching Narh-Bita Hospital HFMS)
  const assetsData = [
    {
      assetTag: 'NBH-RAD-001',
      name: 'GE Logiq e Ultrasound System',
      serialNumber: 'GE-LOG-98421',
      category: AssetCategory.BIOMEDICAL_EQUIPMENT,
      department: 'RADIOLOGY',
      locationRoom: 'Ultrasound Suite 1',
      custodianName: 'Dr. Patrick Osei',
      purchaseDate: new Date('2024-03-15'),
      costPrice: 280000.00,
      usefulLifeYears: 7,
      salvageValue: 20000.00,
      accumDepreciation: 80000.00,
      bookValue: 200000.00,
      operationalStatus: AssetStatus.OPERATIONAL,
      supplierName: 'GE Healthcare Africa',
    },
    {
      assetTag: 'NBH-TH-004',
      name: 'Olympus CV-190 Endoscopy Tower',
      serialNumber: 'OLY-CV-44120',
      category: AssetCategory.BIOMEDICAL_EQUIPMENT,
      department: 'THEATRE',
      locationRoom: 'Main Theatre 1',
      custodianName: 'Dr. Emmanuel Addo',
      purchaseDate: new Date('2023-09-10'),
      costPrice: 395000.00,
      usefulLifeYears: 8,
      salvageValue: 35000.00,
      accumDepreciation: 135000.00,
      bookValue: 260000.00,
      operationalStatus: AssetStatus.OPERATIONAL,
      supplierName: 'Olympus Medical Solutions',
    },
    {
      assetTag: 'NBH-A&E-002',
      name: 'Mindray BeneHeart D6 Defibrillator',
      serialNumber: 'MIN-D6-11928',
      category: AssetCategory.BIOMEDICAL_EQUIPMENT,
      department: 'EMERGENCY_OPD',
      locationRoom: 'Resuscitation Bay',
      custodianName: 'Nurse Supervisor Abena Asare',
      purchaseDate: new Date('2024-01-20'),
      costPrice: 75000.00,
      usefulLifeYears: 5,
      salvageValue: 5000.00,
      accumDepreciation: 28000.00,
      bookValue: 47000.00,
      operationalStatus: AssetStatus.REQUIRES_MAINTENANCE,
      supplierName: 'Mindray Ghana Ltd',
    },
    {
      assetTag: 'NBH-GEN-001',
      name: 'Perkins 250 kVA Standby Soundproof Generator',
      serialNumber: 'PRK-250-99014',
      category: AssetCategory.PLANT_MACHINERY,
      department: 'ESTATES_MAINTENANCE',
      locationRoom: 'Power House Yard',
      custodianName: 'Samuel Darko',
      purchaseDate: new Date('2022-06-10'),
      costPrice: 420000.00,
      usefulLifeYears: 10,
      salvageValue: 40000.00,
      accumDepreciation: 152000.00,
      bookValue: 268000.00,
      operationalStatus: AssetStatus.OPERATIONAL,
      supplierName: 'Mantrac Ghana',
    },
  ];

  for (const a of assetsData) {
    await prisma.fixedAsset.upsert({
      where: { assetTag: a.assetTag },
      update: {},
      create: a,
    });
  }
  console.log('✅ Fixed Assets seeded (Narh-Bita Hospital HFMS Register)');

  console.log('🎉 Narh-Bita Hospital Database successfully seeded!');
}

main()
  .catch((e) => {
    console.error('❌ Seeding error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
