import 'dotenv/config';
import mongoose from 'mongoose';

import Tenant from '../entities/tenant/tenant.model.js';
import Contract from '../entities/contract/contract.model.js';
import Customer from '../entities/customer/customer.model.js';
import { TAX_TYPE } from '../entities/invoice/invoice.constants.js';
import Transporter from '../entities/transporter/transporter.model.js';
import { CONTRACT_STATUSES, CONTRACT_PARTY_TYPES } from '../entities/contract/contract.constants.js';

const DEFAULT_TENANT_ID = '6b3202713eb0413dbb47876a';
const EFFECTIVE_FROM = new Date('2026-04-01T00:00:00.000Z');
const EFFECTIVE_TO = new Date('2027-03-31T23:59:59.999Z');

const SAMPLE_CUSTOMERS = [
  {
    customerName: 'Amazon Transportation Services',
    GSTNo: '27AAICA3918J1ZS',
    PANNo: 'AAICA3918J',
    taxType: TAX_TYPE.FCM_18,
    address: 'Welspun One Logistics Park, Bhiwandi',
    city: 'Bhiwandi',
    state: 'Maharashtra',
    pinCode: '421302',
    cellNo: '9820011001',
    email: 'fleet-ops@amazon-sample.local',
    invoicePrefix: 'AMZ/26-27/',
    invoiceSuffix: '',
    currentInvoiceSerialNumber: 1,
    invoiceDueInDays: 30,
    isActive: true,
  },
  {
    customerName: 'Blinkit Commerce Pvt Ltd',
    GSTNo: '27AAFCG7128C1Z5',
    PANNo: 'AAFCG7128C',
    taxType: TAX_TYPE.RCM_5,
    address: 'Plot M11, Taloja MIDC, Panvel',
    city: 'Panvel',
    state: 'Maharashtra',
    pinCode: '410208',
    cellNo: '9820011002',
    email: 'logistics@blinkit-sample.local',
    invoicePrefix: 'BLI/26-27/',
    invoiceSuffix: '',
    currentInvoiceSerialNumber: 1,
    invoiceDueInDays: 15,
    isActive: true,
  },
  {
    customerName: 'Zomato Hyperpure Pvt Ltd',
    GSTNo: '27AAACZ8867B1Z0',
    PANNo: 'AAACZ8867B',
    taxType: TAX_TYPE.FCM_18,
    address: 'Plot No. 126, N.M. Joshi Marg, Lower Parel',
    city: 'Mumbai',
    state: 'Maharashtra',
    pinCode: '400013',
    cellNo: '9820011003',
    email: 'supply@zomato-sample.local',
    invoicePrefix: 'ZOM/26-27/',
    invoiceSuffix: '',
    currentInvoiceSerialNumber: 1,
    invoiceDueInDays: 15,
    isActive: true,
  },
  {
    customerName: 'Swiggy Instamart Logistics',
    GSTNo: '',
    PANNo: 'AANCS9999K',
    taxType: TAX_TYPE.EXEMPT_0,
    address: 'Turkayamjal IM4-IM5 Hub, Hyderabad',
    city: 'Hyderabad',
    state: 'Telangana',
    pinCode: '501510',
    cellNo: '9820011004',
    email: 'im-ops@swiggy-sample.local',
    invoicePrefix: 'SWI/26-27/',
    invoiceSuffix: '',
    currentInvoiceSerialNumber: 1,
    invoiceDueInDays: 21,
    isActive: true,
  },
];

const SAMPLE_CUSTOMER_CONTRACTS = [
  {
    customerName: 'Amazon Transportation Services',
    title: 'Amazon Bhiwandi FY26-27 Dedicated Fleet',
    city: 'Bhiwandi',
    hub: 'Welspun Hub',
    billingBasis: 'full',
    extraHourBasis: 'daily',
    notes: 'Sample customer contract — full monthly base rate with daily overtime.',
    slabs: [
      {
        vehicleType: 'BOLERO',
        monthlyDays: 30,
        contractHours: 12,
        monthlyKm: 2500,
        baseRate: 48000,
        extraKmRate: 14,
        extraHourRate: 120,
      },
      {
        vehicleType: '14 FT',
        monthlyDays: 30,
        contractHours: 12,
        monthlyKm: 3000,
        baseRate: 78000,
        extraKmRate: 22,
        extraHourRate: 180,
      },
      {
        vehicleType: 'body',
        monthlyDays: 30,
        contractHours: 12,
        monthlyKm: 3000,
        baseRate: 76000,
        extraKmRate: 20,
        extraHourRate: 175,
      },
    ],
  },
  {
    customerName: 'Blinkit Commerce Pvt Ltd',
    title: 'Blinkit Taloja M11 FY26-27 Rate Card',
    city: 'Panvel',
    hub: 'Taloja M11',
    billingBasis: 'prorata',
    extraHourBasis: 'daily',
    notes: 'Sample customer contract — pro-rata billing on billable days.',
    slabs: [
      {
        vehicleType: 'Pickup',
        monthlyDays: 26,
        contractHours: 12,
        monthlyKm: 2200,
        baseRate: 45000,
        extraKmRate: 15,
        extraHourRate: 110,
      },
      {
        vehicleType: 'canter',
        monthlyDays: 26,
        contractHours: 12,
        monthlyKm: 2600,
        baseRate: 62000,
        extraKmRate: 18,
        extraHourRate: 150,
      },
    ],
  },
  {
    customerName: 'Zomato Hyperpure Pvt Ltd',
    title: 'Zomato Lower Parel FY26-27 Cold/Dry',
    city: 'Mumbai',
    hub: 'Lower Parel',
    billingBasis: 'full',
    extraHourBasis: 'monthly',
    notes: 'Sample customer contract — monthly cumulative extra hours.',
    slabs: [
      {
        vehicleType: 'Tata 407',
        monthlyDays: 30,
        contractHours: 12,
        monthlyKm: 2500,
        baseRate: 68000,
        extraKmRate: 19,
        extraHourRate: 160,
      },
      {
        vehicleType: '17 FT',
        monthlyDays: 30,
        contractHours: 12,
        monthlyKm: 3500,
        baseRate: 92000,
        extraKmRate: 24,
        extraHourRate: 200,
      },
    ],
  },
  {
    customerName: 'Swiggy Instamart Logistics',
    title: 'Swiggy Hyderabad IM4 FY26-27',
    city: 'Hyderabad',
    hub: 'IM4-IM5',
    billingBasis: 'prorata',
    extraHourBasis: 'daily',
    notes: 'Sample customer contract — exempt tax customer.',
    slabs: [
      {
        vehicleType: 'BOLERO',
        monthlyDays: 30,
        contractHours: 12,
        monthlyKm: 2400,
        baseRate: 46000,
        extraKmRate: 13,
        extraHourRate: 100,
      },
      {
        vehicleType: 'canter',
        monthlyDays: 30,
        contractHours: 24,
        monthlyKm: 4000,
        baseRate: 85000,
        extraKmRate: 21,
        extraHourRate: 170,
      },
    ],
  },
];

const SAMPLE_TRANSPORTER_SLABS = [
  {
    titleSuffix: 'FY26-27 Vendor Rate Card',
    city: 'Bhiwandi',
    hub: 'Welspun Hub',
    billingBasis: 'full',
    extraHourBasis: 'daily',
    notes: 'Sample transporter contract (below client slab for margin tracking).',
    slabs: [
      {
        vehicleType: 'BOLERO',
        monthlyDays: 30,
        contractHours: 12,
        monthlyKm: 2500,
        baseRate: 42000,
        extraKmRate: 12,
        extraHourRate: 100,
      },
      {
        vehicleType: 'body',
        monthlyDays: 30,
        contractHours: 12,
        monthlyKm: 3000,
        baseRate: 68000,
        extraKmRate: 18,
        extraHourRate: 150,
      },
      {
        vehicleType: 'canter',
        monthlyDays: 30,
        contractHours: 12,
        monthlyKm: 2600,
        baseRate: 56000,
        extraKmRate: 16,
        extraHourRate: 130,
      },
    ],
  },
  {
    titleSuffix: 'FY26-27 Mumbai/Panvel Vendor Card',
    city: 'Panvel',
    hub: 'Taloja M11',
    billingBasis: 'prorata',
    extraHourBasis: 'daily',
    notes: 'Sample transporter contract — pro-rata vendor billing.',
    slabs: [
      {
        vehicleType: 'Pickup',
        monthlyDays: 26,
        contractHours: 12,
        monthlyKm: 2200,
        baseRate: 39000,
        extraKmRate: 13,
        extraHourRate: 95,
      },
      {
        vehicleType: '14 FT',
        monthlyDays: 30,
        contractHours: 12,
        monthlyKm: 3000,
        baseRate: 70000,
        extraKmRate: 19,
        extraHourRate: 155,
      },
    ],
  },
];

function parseArgs(argv) {
  const args = {
    tenantId: DEFAULT_TENANT_ID,
    apply: false,
  };

  for (const raw of argv) {
    if (raw === '--apply') {
      args.apply = true;
    } else if (raw === '--dry-run') {
      args.apply = false;
    } else if (raw.startsWith('--tenant=')) {
      args.tenantId = raw.slice('--tenant='.length).trim();
    } else if (raw === '--help' || raw === '-h') {
      console.log(`
Usage:
  node scripts/seed-sample-customers-contracts.js [options]

Options:
  --tenant=<id>   Target tenant ObjectId (default: ${DEFAULT_TENANT_ID})
  --dry-run       Preview sample records without writing (default)
  --apply         Insert/update sample customers and contracts in MONGO_URI
  --help, -h      Show this help message
`);
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${raw}`);
    }
  }

  return args;
}

async function upsertCustomer(tenantOid, data) {
  const existing = await Customer.findOne({
    tenant: tenantOid,
    customerName: data.customerName,
  });

  if (existing) {
    Object.assign(existing, data);
    await existing.save();
    return { doc: existing, action: 'updated' };
  }

  const created = await Customer.create({ ...data, tenant: tenantOid });
  return { doc: created, action: 'inserted' };
}

async function upsertContract(tenantOid, query, data) {
  const existing = await Contract.findOne({ tenant: tenantOid, ...query });
  if (existing) {
    Object.assign(existing, data, { 'meta.lastModified': new Date() });
    await existing.save();
    return { doc: existing, action: 'updated' };
  }

  const created = await Contract.create({
    ...data,
    meta: { lastModified: new Date() },
    tenant: tenantOid,
  });
  return { doc: created, action: 'inserted' };
}

async function main() {
  const { tenantId, apply } = parseArgs(process.argv.slice(2));

  if (!mongoose.Types.ObjectId.isValid(tenantId)) {
    throw new Error(`Invalid tenant ObjectId: ${tenantId}`);
  }

  const tenantOid = new mongoose.Types.ObjectId(tenantId);

  console.log(`Mode:      ${apply ? 'APPLY (writing to database)' : 'DRY RUN (no writes)'}`);
  console.log(`Tenant ID: ${tenantId}`);
  console.log('\nSample records prepared:');
  console.log(`  Customers:            ${SAMPLE_CUSTOMERS.length}`);
  console.log(`  Customer Contracts:   ${SAMPLE_CUSTOMER_CONTRACTS.length}`);
  console.log(`  Transporter Contracts: up to ${SAMPLE_TRANSPORTER_SLABS.length} (if transporters exist)`);

  console.log('\nCustomers:');
  for (const c of SAMPLE_CUSTOMERS) {
    console.log(`  - ${c.customerName} (${c.city}, ${c.taxType}, prefix=${c.invoicePrefix})`);
  }

  console.log('\nCustomer Contracts:');
  for (const ct of SAMPLE_CUSTOMER_CONTRACTS) {
    const types = ct.slabs.map((s) => `${s.vehicleType}@${s.baseRate}`).join(', ');
    console.log(`  - ${ct.title} [${ct.billingBasis}/${ct.extraHourBasis}] -> ${types}`);
  }

  if (!apply) {
    console.log('\nDry run complete. Re-run with --apply to write to MongoDB.');
    return;
  }

  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is not set in environment / .env');
  }

  await mongoose.connect(process.env.MONGO_URI, { maxPoolSize: 5 });
  console.log('\nConnected to MongoDB.');

  try {
    const tenant = await Tenant.findById(tenantOid).select('_id name').lean();
    if (!tenant) {
      throw new Error(`Tenant ${tenantId} not found in Tenants collection.`);
    }
    console.log(`Target Tenant: ${tenant.name}`);

    const customerMap = new Map();
    const customerStats = { inserted: 0, updated: 0 };
    for (const c of SAMPLE_CUSTOMERS) {
      const { doc, action } = await upsertCustomer(tenantOid, c);
      customerMap.set(c.customerName, doc._id);
      customerStats[action]++;
    }

    const custContractStats = { inserted: 0, updated: 0 };
    for (const ct of SAMPLE_CUSTOMER_CONTRACTS) {
      const customerId = customerMap.get(ct.customerName);
      const { doc, action } = await upsertContract(
        tenantOid,
        { partyType: CONTRACT_PARTY_TYPES.CUSTOMER, customerId, title: ct.title },
        {
          title: ct.title,
          city: ct.city,
          hub: ct.hub,
          partyType: CONTRACT_PARTY_TYPES.CUSTOMER,
          customerId,
          transporterId: null,
          billingBasis: ct.billingBasis,
          extraHourBasis: ct.extraHourBasis,
          effectiveFrom: EFFECTIVE_FROM,
          effectiveTo: EFFECTIVE_TO,
          status: CONTRACT_STATUSES.ACTIVE,
          notes: ct.notes,
          slabs: ct.slabs,
        }
      );
      custContractStats[action]++;
      console.log(`  Customer Contract ${action}: ${doc.contractNo} — ${doc.title}`);
    }

    const transporters = await Transporter.find({ tenant: tenantOid, isActive: true })
      .sort({ transportName: 1 })
      .limit(SAMPLE_TRANSPORTER_SLABS.length)
      .select('_id transportName')
      .lean();

    const tpContractStats = { inserted: 0, updated: 0 };
    for (let i = 0; i < transporters.length; i++) {
      const tp = transporters[i];
      const template = SAMPLE_TRANSPORTER_SLABS[i];
      const title = `${tp.transportName} — ${template.titleSuffix}`;
      const { doc, action } = await upsertContract(
        tenantOid,
        {
          partyType: CONTRACT_PARTY_TYPES.TRANSPORTER,
          transporterId: tp._id,
          title,
        },
        {
          title,
          city: template.city,
          hub: template.hub,
          partyType: CONTRACT_PARTY_TYPES.TRANSPORTER,
          customerId: null,
          transporterId: tp._id,
          billingBasis: template.billingBasis,
          extraHourBasis: template.extraHourBasis,
          effectiveFrom: EFFECTIVE_FROM,
          effectiveTo: EFFECTIVE_TO,
          status: CONTRACT_STATUSES.ACTIVE,
          notes: template.notes,
          slabs: template.slabs,
        }
      );
      tpContractStats[action]++;
      console.log(`  Transporter Contract ${action}: ${doc.contractNo} — ${doc.title}`);
    }

    console.log('\nSeed summary:');
    console.log(
      `  Customers:             inserted=${customerStats.inserted} updated=${customerStats.updated}`
    );
    console.log(
      `  Customer Contracts:    inserted=${custContractStats.inserted} updated=${custContractStats.updated}`
    );
    console.log(
      `  Transporter Contracts: inserted=${tpContractStats.inserted} updated=${tpContractStats.updated}`
    );
  } finally {
    await mongoose.disconnect();
    console.log('Disconnected from MongoDB.');
  }
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
