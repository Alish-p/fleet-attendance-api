import _ from 'lodash';

/**
 * Recursively converts nested objects into MongoDB dot-notation paths.
 * Leaves arrays, Dates, nulls, and designated leaf objects (like Map payloads) intact.
 */
function toDotNotation(obj, prefix = '', customLeafKeys = ['fields']) {
  const result = {};

  if (!obj || typeof obj !== 'object') {
    return result;
  }

  for (const [key, value] of Object.entries(obj)) {
    if (value === undefined) continue;

    const fullKey = prefix ? `${prefix}.${key}` : key;

    const isLeaf =
      value === null ||
      typeof value !== 'object' ||
      Array.isArray(value) ||
      value instanceof Date ||
      customLeafKeys.includes(key);

    if (isLeaf) {
      result[fullKey] = value;
    } else {
      Object.assign(result, toDotNotation(value, fullKey, customLeafKeys));
    }
  }

  return result;
}

const PROTECTED_FIELDS = new Set(['_id', 'id', 'tenant', '__v', 'createdAt', 'updatedAt']);

const TENANT_ADMIN_PROTECTED_FIELDS = [
  'subscription',
  'paymentHistory',
  'isActive',
  'logoKey',
  'logoUrl',
  'logoUpdatedAt',
  'signatureKey',
  'signatureUrl',
  'signatureUpdatedAt',
];

/**
 * Removes immutable/system fields from incoming request payloads so clients
 * cannot overwrite ownership (`tenant`) or document identity (`_id`).
 */
function stripProtectedFields(body = {}, extraFields = []) {
  if (!body || typeof body !== 'object') return {};

  const blocked = extraFields.length
    ? new Set([...PROTECTED_FIELDS, ...extraFields])
    : PROTECTED_FIELDS;

  return Object.fromEntries(
    Object.entries(body).filter(([key, value]) => value !== undefined && !blocked.has(key))
  );
}

function addTenantToQuery(req, query = {}) {
  return { ...query, tenant: req.tenant };
}

/**
 * Strips sensitive GPS provider credentials (such as passwords) before returning
 * a tenant document to client APIs, replacing them with a safe `hasPassword` flag.
 */
function sanitizeTenant(tenant) {
  if (!tenant) return tenant;
  const obj =
    typeof tenant.toObject === 'function'
      ? tenant.toObject({ flattenMaps: true })
      : { ...tenant };

  if (obj?.config?.subtrip?.fields instanceof Map) {
    obj.config = {
      ...obj.config,
      subtrip: {
        ...obj.config.subtrip,
        fields: Object.fromEntries(obj.config.subtrip.fields),
      },
    };
  }

  const cfg = obj?.integrations?.vehicleGPS?.config;
  if (cfg && typeof cfg === 'object' && !Array.isArray(cfg)) {
    const cleanCfg = { ...cfg };
    const hasPassword = Boolean(cleanCfg.password || cleanCfg.hasPassword);
    delete cleanCfg.password;
    cleanCfg.hasPassword = hasPassword;

    obj.integrations = {
      ...obj.integrations,
      vehicleGPS: {
        ...obj.integrations.vehicleGPS,
        config: cleanCfg,
      },
    };
  }

  return obj;
}

/**
 * Cleans incoming tenant update payloads so blank GPS passwords or client-only
 * `hasPassword` flags never overwrite an already-saved GPS credential in DB.
 */
function prepareTenantGpsUpdatePayload(body) {
  if (!body || typeof body !== 'object') return body;
  const gps = body?.integrations?.vehicleGPS;
  if (!gps || typeof gps !== 'object') return body;

  const next = {
    ...body,
    integrations: {
      ...body.integrations,
      vehicleGPS: { ...gps },
    },
  };

  const cfg = next.integrations.vehicleGPS.config;
  if (cfg === null) {
    delete next.integrations.vehicleGPS.config;
    return next;
  }

  if (cfg && typeof cfg === 'object' && !Array.isArray(cfg)) {
    const cleanCfg = { ...cfg };
    delete cleanCfg.hasPassword;

    if (typeof cleanCfg.password !== 'string' || cleanCfg.password.trim() === '') {
      delete cleanCfg.password;
    }

    if (Object.keys(cleanCfg).length === 0) {
      delete next.integrations.vehicleGPS.config;
    } else {
      next.integrations.vehicleGPS.config = cleanCfg;
    }
  }

  return next;
}

/**
 * Computes a flat `$set` payload containing only fields whose values differ
 * from the existing tenant document. Preserves sibling keys inside
 * `config.subtrip.fields` by merging per field key rather than replacing the whole Map.
 */
function computeTenantDiffSet(existingTenant, incomingBody) {
  if (!incomingBody || typeof incomingBody !== 'object') {
    return {};
  }

  const existingObj =
    typeof existingTenant?.toObject === 'function'
      ? existingTenant.toObject({ flattenMaps: true })
      : existingTenant || {};

  const diffSet = {};

  // Handle `config.subtrip.fields` per key so partial updates do not wipe sibling field configs
  const incomingFields = incomingBody?.config?.subtrip?.fields;
  if (incomingFields && typeof incomingFields === 'object' && !Array.isArray(incomingFields)) {
    for (const [fieldKey, incomingEntry] of Object.entries(incomingFields)) {
      if (!incomingEntry || typeof incomingEntry !== 'object') continue;
      const existingEntry = existingObj?.config?.subtrip?.fields?.[fieldKey] || {};
      const mergedEntry = {
        visibility: existingEntry.visibility || 'optional',
        ...existingEntry,
        ...incomingEntry,
      };
      if (!_.isEqual(existingEntry, mergedEntry)) {
        diffSet[`config.subtrip.fields.${fieldKey}`] = mergedEntry;
      }
    }
  }

  // Clone without `config.subtrip.fields` before running dot-notation flattening
  const bodyWithoutFields = { ...incomingBody };
  if (bodyWithoutFields.config?.subtrip?.fields !== undefined) {
    const { fields: _ignored, ...restSubtrip } = bodyWithoutFields.config.subtrip;
    bodyWithoutFields.config = {
      ...bodyWithoutFields.config,
      subtrip: restSubtrip,
    };
  }

  const dotUpdates = toDotNotation(bodyWithoutFields);
  for (const [path, nextVal] of Object.entries(dotUpdates)) {
    const prevVal = _.get(existingObj, path);
    if (!_.isEqual(prevVal, nextVal)) {
      diffSet[path] = nextVal;
    }
  }

  return diffSet;
}

export {
  toDotNotation,
  sanitizeTenant,
  addTenantToQuery,
  stripProtectedFields,
  computeTenantDiffSet,
  TENANT_ADMIN_PROTECTED_FIELDS,
  prepareTenantGpsUpdatePayload,
};
