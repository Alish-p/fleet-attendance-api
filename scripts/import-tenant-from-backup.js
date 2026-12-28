import fs from 'fs';
import 'dotenv/config';
import path from 'path';
import mongoose from 'mongoose';
import { fileURLToPath } from 'url';

import Driver from '../entities/driver/driver.model.js';
import Tenant from '../entities/tenant/tenant.model.js';
import Vehicle from '../entities/vehicle/vehicle.model.js';
import Transporter from '../entities/transporter/transporter.model.js';
import {
  TAX_TYPE as TRANSPORTER_TAX_TYPE,
  DEFAULT_TAX_TYPE as DEFAULT_TRANSPORTER_TAX_TYPE,
} from '../entities/transporterPayment/transporterPayment.constants.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_TENANT_ID = '6a15a11a720f71e5f073e2e0';
const DEFAULT_BACKUPS_ROOT = path.resolve(__dirname, '../../transport-api/backups');

function parseArgs(argv) {
  const args = {
    tenantId: DEFAULT_TENANT_ID,
    targetTenantId: null,
    backupDir: null,
    apply: false,
  };

  for (const raw of argv) {
    if (raw === '--apply') {
      args.apply = true;
    } else if (raw === '--dry-run') {
      args.apply = false;
    } else if (raw.startsWith('--tenant=')) {
      args.tenantId = raw.slice('--tenant='.length).trim();
    } else if (raw.startsWith('--target-tenant=')) {
      args.targetTenantId = raw.slice('--target-tenant='.length).trim();
    } else if (raw.startsWith('--backup=')) {
      args.backupDir = path.resolve(raw.slice('--backup='.length).trim());
    } else if (raw === '--help' || raw === '-h') {
      printUsage();
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${raw}`);
    }
  }

  if (!args.targetTenantId) {
    args.targetTenantId = args.tenantId;
  }

  return args;
}

function printUsage() {
  console.log(`
Usage:
  node scripts/import-tenant-from-backup.js [options]

Imports only Transporters, Vehicles, and Drivers for a tenant from a transport-api backup.

Options:
  --tenant=<id>         Source tenant ObjectId in the backup (default: ${DEFAULT_TENANT_ID})
  --target-tenant=<id>  Destination tenant ObjectId in MongoDB (default: same as --tenant)
  --backup=<path>       Path to a backup folder (default: latest test-backup-* in ../transport-api/backups)
  --dry-run             Preview transformations and counts without writing (default)
  --apply               Write transformed documents to MONGO_URI (idempotent upsert)
  --help, -h            Show this help message
`);
}

function resolveLatestBackupDir(backupsRoot, tenantId) {
  if (!fs.existsSync(backupsRoot)) {
    throw new Error(`Backups directory not found: ${backupsRoot}`);
  }

  const candidates = fs
    .readdirSync(backupsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.startsWith('test-backup-'))
    .map((entry) => entry.name)
    .sort()
    .reverse();

  for (const dirName of candidates) {
    const fullDir = path.join(backupsRoot, dirName);
    const transportersFile = path.join(fullDir, 'transporters.json');
    if (!fs.existsSync(transportersFile)) continue;
    const transporters = readJsonArray(transportersFile);
    if (transporters.some((doc) => extractId(doc.tenant) === tenantId)) {
      return fullDir;
    }
  }

  throw new Error(`No test-backup-* folder containing tenant ${tenantId} found in ${backupsRoot}`);
}

function extractId(val) {
  if (!val) return null;
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'object' && typeof val.$oid === 'string') return val.$oid.trim();
  return String(val);
}

function toObjectId(val) {
  const id = extractId(val);
  if (!id || !mongoose.Types.ObjectId.isValid(id)) return null;
  return new mongoose.Types.ObjectId(id);
}

function toDate(val) {
  if (!val) return undefined;
  const raw = typeof val === 'object' && val.$date ? val.$date : val;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

function readJsonArray(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const raw = fs.readFileSync(filePath, 'utf8');
  const parsed = JSON.parse(raw);
  return Array.isArray(parsed) ? parsed : [];
}

function readCollection(backupDir, name) {
  return readJsonArray(path.join(backupDir, `${name}.json`));
}

function mapTransporterTaxType(gstEnabled) {
  if (gstEnabled === true) return TRANSPORTER_TAX_TYPE.FCM_18;
  return DEFAULT_TRANSPORTER_TAX_TYPE;
}

function transformTransporter(raw, targetTenantOid) {
  return {
    _id: toObjectId(raw._id),
    transportName: String(raw.transportName || '').trim(),
    ownerName: String(raw.ownerName || '').trim(),
    address: String(raw.address || '').trim(),
    city: String(raw.city || '').trim(),
    state: String(raw.state || '').trim(),
    pinNo: String(raw.pinNo || '').trim(),
    cellNo: String(raw.cellNo || '').trim(),
    emailId: String(raw.emailId || '').trim(),
    paymentMode: String(raw.paymentMode || '').trim() || 'BankTransfer',
    panNo: String(raw.panNo || '').trim(),
    gstNo: String(raw.gstNo || '').trim(),
    taxType: mapTransporterTaxType(raw.gstEnabled),
    tdsPercentage: Math.max(0, Number(raw.tdsPercentage ?? 1)),
    podCharges: Math.max(0, Number(raw.podCharges ?? 0)),
    bankDetails: {
      name: raw.bankDetails?.name || '',
      branch: raw.bankDetails?.branch || '',
      ifsc: raw.bankDetails?.ifsc || '',
      place: raw.bankDetails?.place || '',
      accNo: raw.bankDetails?.accNo || '',
    },
    isActive: raw.isActive !== false,
    tenant: targetTenantOid,
  };
}

function deduplicateVehicles(rawVehicles, validTransporterIds, targetTenantOid, warnings) {
  // Prefer vehicles with currentOdometerUpdatedAt so the most actively used record wins duplicates.
  const sorted = [...rawVehicles].sort((a, b) => {
    const aHasOdo = Boolean(a.currentOdometerUpdatedAt);
    const bHasOdo = Boolean(b.currentOdometerUpdatedAt);
    if (aHasOdo !== bHasOdo) return aHasOdo ? -1 : 1;
    return String(extractId(a._id)).localeCompare(String(extractId(b._id)));
  });

  const seenNos = new Set();
  const docs = [];
  let skippedDuplicates = 0;

  for (const raw of sorted) {
    const vehicleNo = String(raw.vehicleNo || '').trim().toUpperCase();
    if (!vehicleNo) {
      warnings.push(`Skipping vehicle ${extractId(raw._id)}: empty vehicleNo`);
      skippedDuplicates++;
      continue;
    }
    if (seenNos.has(vehicleNo)) {
      warnings.push(
        `Skipping duplicate vehicleNo ${vehicleNo} (_id=${extractId(raw._id)}, type=${raw.vehicleType})`
      );
      skippedDuplicates++;
      continue;
    }
    seenNos.add(vehicleNo);

    const rawTransporterId = extractId(raw.transporter);
    let transporterOid = null;
    if (rawTransporterId) {
      if (validTransporterIds.has(rawTransporterId)) {
        transporterOid = toObjectId(rawTransporterId);
      } else {
        warnings.push(
          `Vehicle ${vehicleNo}: transporter ${rawTransporterId} not in tenant backup, setting null`
        );
      }
    }

    docs.push({
      _id: toObjectId(raw._id),
      vehicleNo,
      vehicleType: String(raw.vehicleType || '').trim(),
      vehicleCompany: String(raw.vehicleCompany || '').trim(),
      modelType: String(raw.modelType || '').trim(),
      manufacturingYear: raw.manufacturingYear ? Number(raw.manufacturingYear) : undefined,
      loadingCapacity: raw.loadingCapacity ? Number(raw.loadingCapacity) : undefined,
      isOwn: Boolean(raw.isOwn),
      transporter: transporterOid,
      currentOdometer: Math.max(0, Number(raw.currentOdometer || 0)),
      currentOdometerUpdatedAt: toDate(raw.currentOdometerUpdatedAt),
      isActive: raw.isActive !== false,
      notes: '',
      tenant: targetTenantOid,
    });
  }

  return { docs, skippedDuplicates };
}

function deduplicateDrivers(rawDrivers, targetTenantOid, warnings) {
  const seenCells = new Set();
  const docs = [];
  let skippedDuplicates = 0;

  for (const raw of rawDrivers) {
    const cell = String(raw.driverCellNo || '').trim();
    if (!cell) {
      warnings.push(`Skipping driver ${extractId(raw._id)}: empty driverCellNo`);
      skippedDuplicates++;
      continue;
    }
    if (seenCells.has(cell)) {
      warnings.push(`Skipping duplicate driverCellNo ${cell} (_id=${extractId(raw._id)})`);
      skippedDuplicates++;
      continue;
    }
    seenCells.add(cell);

    docs.push({
      _id: toObjectId(raw._id),
      driverName: String(raw.driverName || '').trim(),
      driverCellNo: cell,
      driverLicenceNo: String(raw.driverLicenceNo || '').trim(),
      licenseTo: toDate(raw.licenseTo),
      aadharNo: String(raw.aadharNo || '').trim(),
      type: raw.type === 'Own' ? 'Own' : 'Market',
      driverPresentAddress: String(raw.driverPresentAddress || '').trim(),
      isActive: raw.isActive !== false,
      tenant: targetTenantOid,
    });
  }

  return { docs, skippedDuplicates };
}

async function upsertById(Model, docs) {
  let inserted = 0;
  let updated = 0;

  for (const doc of docs) {
    const existing = await Model.findById(doc._id).select('_id').lean();
    await Model.findOneAndUpdate(
      { _id: doc._id },
      { $set: doc },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );
    if (existing) updated++;
    else inserted++;
  }

  return { inserted, updated };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const { tenantId, targetTenantId, apply } = args;

  if (!mongoose.Types.ObjectId.isValid(tenantId)) {
    throw new Error(`Invalid source tenant ObjectId: ${tenantId}`);
  }
  if (!mongoose.Types.ObjectId.isValid(targetTenantId)) {
    throw new Error(`Invalid target tenant ObjectId: ${targetTenantId}`);
  }

  const backupDir = args.backupDir || resolveLatestBackupDir(DEFAULT_BACKUPS_ROOT, tenantId);
  const targetTenantOid = toObjectId(targetTenantId);
  const warnings = [];

  console.log(`Mode:          ${apply ? 'APPLY (writing to database)' : 'DRY RUN (no writes)'}`);
  console.log(`Source Tenant: ${tenantId}`);
  console.log(`Target Tenant: ${targetTenantId}`);
  console.log(`Backup:        ${backupDir}`);

  const rawTransporters = readCollection(backupDir, 'transporters').filter(
    (doc) => extractId(doc.tenant) === tenantId
  );
  const rawVehicles = readCollection(backupDir, 'vehicles').filter(
    (doc) => extractId(doc.tenant) === tenantId
  );
  const rawDrivers = readCollection(backupDir, 'drivers').filter(
    (doc) => extractId(doc.tenant) === tenantId
  );

  const transporterDocs = rawTransporters.map((t) => transformTransporter(t, targetTenantOid));
  const validTransporterIds = new Set(transporterDocs.map((t) => t._id.toString()));
  const { docs: vehicleDocs, skippedDuplicates: skippedVehicles } = deduplicateVehicles(
    rawVehicles,
    validTransporterIds,
    targetTenantOid,
    warnings
  );
  const { docs: driverDocs, skippedDuplicates: skippedDrivers } = deduplicateDrivers(
    rawDrivers,
    targetTenantOid,
    warnings
  );

  console.log('\nPrepared counts:');
  console.log(`  Transporters: ${transporterDocs.length}`);
  console.log(`  Vehicles:     ${vehicleDocs.length} (skipped duplicates: ${skippedVehicles})`);
  console.log(`  Drivers:      ${driverDocs.length} (skipped duplicates: ${skippedDrivers})`);

  if (warnings.length > 0) {
    console.log('\nWarnings / adjustments:');
    for (const msg of warnings) {
      console.log(`  - ${msg}`);
    }
  }

  if (!apply) {
    console.log('\nDry run complete. Re-run with --apply to upload to MongoDB.');
    return;
  }

  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is not set in environment / .env');
  }

  await mongoose.connect(process.env.MONGO_URI, { maxPoolSize: 5 });
  console.log('\nConnected to MongoDB.');

  try {
    const targetTenantExists = await Tenant.exists({ _id: targetTenantOid });
    if (!targetTenantExists) {
      console.warn(
        `Warning: target tenant ${targetTenantId} does not exist in Tenants collection yet.`
      );
    }

    const transporterResult = await upsertById(Transporter, transporterDocs);
    const vehicleResult = await upsertById(Vehicle, vehicleDocs);
    const driverResult = await upsertById(Driver, driverDocs);

    console.log('\nUpload summary:');
    console.log(
      `  Transporters: inserted=${transporterResult.inserted} updated=${transporterResult.updated}`
    );
    console.log(
      `  Vehicles:     inserted=${vehicleResult.inserted} updated=${vehicleResult.updated} skipped_dup=${skippedVehicles}`
    );
    console.log(
      `  Drivers:      inserted=${driverResult.inserted} updated=${driverResult.updated} skipped_dup=${skippedDrivers}`
    );
  } finally {
    await mongoose.disconnect();
    console.log('Disconnected from MongoDB.');
  }
}

main().catch((err) => {
  console.error('Import failed:', err);
  process.exit(1);
});
