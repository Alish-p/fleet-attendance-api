const DEFAULT_FASTAG_URL =
  process.env.FASTAG_API_URL || 'https://logitrack.webcorevision.com:5000/api/fastag';
const REQUEST_TIMEOUT_MS = 15 * 1000;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function cleanStr(val) {
  if (val === null || val === undefined) return null;
  const s = String(val).trim();
  return s || null;
}

function normalizeVehicleNoForProvider(vehicleNo) {
  return String(vehicleNo || '')
    .replace(/[^a-z0-9]/gi, '')
    .toUpperCase();
}

/**
 * Parse ULIP/NETC FASTag timestamps like "2026-10-30 12:26:09.0" as IST (+05:30).
 * Strings that already include a timezone offset or trailing "Z" are parsed as-is.
 */
function parseReaderReadTime(input) {
  const s = cleanStr(input);
  if (!s) return null;

  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(s)) {
    const parsed = new Date(s);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?$/);
  if (m) {
    const [, yyyy, mm, dd, hh, min, ss, frac = '0'] = m;
    const ms = Number(frac.slice(0, 3).padEnd(3, '0'));
    const utcMs =
      Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd), Number(hh), Number(min), Number(ss), ms) -
      IST_OFFSET_MS;
    const date = new Date(utcMs);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const fallback = new Date(s);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

/**
 * Parse FASTag "lat,lng" geocode strings into validated coordinates.
 */
function parseGeocode(geocode) {
  const s = cleanStr(geocode);
  if (!s) return null;

  const parts = s.split(',').map((part) => Number(part.trim()));
  if (parts.length !== 2) return null;

  const [latitude, longitude] = parts;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;

  return { latitude, longitude };
}

function getFastagPayload(raw) {
  if (Array.isArray(raw?.response)) {
    const entry = raw.response[0];
    if (entry?.response && typeof entry.response === 'object') {
      return entry.response;
    }
  }
  if (raw?.response && typeof raw.response === 'object') {
    return raw.response;
  }
  return null;
}

function hasProviderError(err) {
  if (err === undefined || err === null || err === false) return false;
  if (typeof err === 'string') {
    const normalized = err.trim().toLowerCase();
    return normalized !== '' && normalized !== 'false';
  }
  return true;
}

function normalizeTransaction(txn) {
  if (!txn || typeof txn !== 'object') return null;

  const coords = parseGeocode(txn.tollPlazaGeocode);
  const readerReadTime = parseReaderReadTime(txn.readerReadTime);

  return {
    seqNo: cleanStr(txn.seqNo),
    readerReadTime,
    tollPlazaName: cleanStr(txn.tollPlazaName) || 'Unknown Toll Plaza',
    tollPlazaId: cleanStr(txn.tollPlazaId),
    tollPlazaCode: cleanStr(txn.tollPlazaCode),
    laneDirection: cleanStr(txn.laneDirection),
    latitude: coords?.latitude ?? null,
    longitude: coords?.longitude ?? null,
    vehicleRegNo: cleanStr(txn.vehicleRegNo),
    vehicleType: cleanStr(txn.vehicleType),
  };
}

function normalizeFastagResponse(raw, fallbackVehicleNo = null) {
  if (hasProviderError(raw?.error)) {
    const errorMsg = typeof raw.error === 'string' ? raw.error : JSON.stringify(raw.error);
    throw new Error(`FASTag provider error: ${errorMsg}`);
  }

  const payload = getFastagPayload(raw);
  if (!payload) {
    throw new Error(raw?.message || 'FASTag provider returned an unexpected response');
  }

  const result = String(payload.result || '').toUpperCase();
  const errCode = cleanStr(payload.vehicle?.errCode);
  const providerTimestamp = cleanStr(payload.ts);

  // errCode "740" is the standard ULIP/NETC code for "vehicle not found / no toll transactions".
  if (errCode === '740') {
    return {
      vehicleNo: normalizeVehicleNoForProvider(fallbackVehicleNo) || null,
      vehicleType: null,
      result: 'NOT_FOUND',
      errCode,
      providerTimestamp,
      lastCrossing: null,
      crossings: [],
    };
  }

  if (result && result !== 'SUCCESS') {
    const msg =
      cleanStr(payload.message) ||
      cleanStr(raw?.message) ||
      `FASTag lookup failed (${errCode || result})`;
    throw new Error(msg);
  }

  const rawTxn = payload.vehicle?.vehltxnList?.txn;
  let txnList = [];
  if (Array.isArray(rawTxn)) {
    txnList = rawTxn;
  } else if (rawTxn && typeof rawTxn === 'object') {
    txnList = [rawTxn];
  }

  const normalizedCrossings = txnList
    .map(normalizeTransaction)
    .filter(Boolean)
    .sort((a, b) => {
      const timeA = a.readerReadTime ? a.readerReadTime.getTime() : 0;
      const timeB = b.readerReadTime ? b.readerReadTime.getTime() : 0;
      return timeB - timeA;
    });

  const firstWithMeta = normalizedCrossings.find((item) => item.vehicleRegNo || item.vehicleType);
  const crossings = normalizedCrossings.map(
    ({ vehicleRegNo: _regNo, vehicleType: _vehicleType, ...rest }) => rest
  );

  if (crossings.length === 0) {
    return {
      vehicleNo:
        firstWithMeta?.vehicleRegNo || normalizeVehicleNoForProvider(fallbackVehicleNo) || null,
      vehicleType: firstWithMeta?.vehicleType || null,
      result: 'NOT_FOUND',
      errCode,
      providerTimestamp,
      lastCrossing: null,
      crossings: [],
    };
  }

  return {
    vehicleNo:
      firstWithMeta?.vehicleRegNo || normalizeVehicleNoForProvider(fallbackVehicleNo) || null,
    vehicleType: firstWithMeta?.vehicleType || null,
    result: 'SUCCESS',
    errCode,
    providerTimestamp,
    lastCrossing: crossings[0],
    crossings,
  };
}

async function fetchFastagCrossings(vehicleNo) {
  const normalizedNo = normalizeVehicleNoForProvider(vehicleNo);
  if (!normalizedNo) {
    throw new Error('Valid vehicle number is required');
  }

  const url = DEFAULT_FASTAG_URL;
  const headers = {
    accept: '*/*',
    'Content-Type': 'application/json',
  };

  if (url.includes('logitrack.webcorevision.com')) {
    headers.origin = 'https://logitrack.webcorevision.com:5000';
    headers.referer = 'https://logitrack.webcorevision.com:5000/logitrack/tools/vehicle-tracking';
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ vehiclenumber: normalizedNo }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`FASTag API failed: ${res.status} ${res.statusText} - ${text}`);
    }

    return await res.json();
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('FASTag API request timed out');
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

export {
  parseGeocode,
  parseReaderReadTime,
  fetchFastagCrossings,
  normalizeFastagResponse,
  normalizeVehicleNoForProvider,
};
