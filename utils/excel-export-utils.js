import { roundCurrency } from './format-utils.js';

/**
 * Pure utility functions for Excel exports (no Express, ExcelJS, or DB dependencies).
 */

/**
 * Resolves the active export columns from a mapping, query param, and optional defaults.
 *
 * @param {Record<string, object>} columnMapping - Map of frontend column IDs to column definitions.
 * @param {string|string[]} [requestedColumns] - Comma-separated column IDs (or array of IDs).
 * @param {string[]|object[]} [defaultColumns] - Default column IDs or column definition objects.
 * @returns {object[]}
 */
export function resolveExportColumns(columnMapping, requestedColumns, defaultColumns) {
  let resolved = [];

  if (requestedColumns) {
    const ids = Array.isArray(requestedColumns)
      ? requestedColumns
      : String(requestedColumns).split(',');

    resolved = ids
      .map((id) => String(id).trim())
      .map((id) => columnMapping[id])
      .filter(Boolean);
  }

  if (resolved.length > 0) {
    return resolved;
  }

  if (Array.isArray(defaultColumns) && defaultColumns.length > 0) {
    return defaultColumns
      .map((entry) => (typeof entry === 'string' ? columnMapping[entry] : entry))
      .filter(Boolean);
  }

  return Object.values(columnMapping);
}

/**
 * Strips custom formatter/totals metadata so ExcelJS receives clean column definitions.
 *
 * @param {object[]} exportColumns
 * @returns {Array<{ header: string, key: string, width?: number }>}
 */
export function toWorksheetColumns(exportColumns) {
  return exportColumns.map(({ header, key, width }) => ({
    header,
    key,
    ...(width !== undefined ? { width } : {}),
  }));
}

/**
 * Formats a date-like value as YYYY-MM-DD, returning `fallback` when missing or invalid.
 *
 * @param {Date|string|number|null|undefined} value
 * @param {string} [fallback='-']
 * @returns {string}
 */
export function formatIsoDateCell(value, fallback = '-') {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return date.toISOString().split('T')[0];
}

/**
 * Builds a single worksheet row object from a source document using column definitions.
 *
 * Column options supported on each column entry:
 * - `type`: `'date'` (YYYY-MM-DD) | `'number'` (rounded to 2 decimals)
 * - `fallback`: per-column fallback string
 * - `value(doc, context)`: derives the raw cell value (overrides `mapped[key]` / `doc[key]`)
 * - `format(rawValue, doc, context)`: custom cell formatter (overrides `type` / default formatting)
 *
 * @param {object} doc
 * @param {object[]} exportColumns
 * @param {object} [options]
 * @param {function} [options.mapRow] - Optional `(doc, context) => object` to precompute shared fields.
 * @param {string} [options.fallback='-'] - Default fallback for null/undefined/empty values.
 * @param {object} [options.rowContext] - Optional extra context forwarded to `mapRow`/`value`/`format`.
 * @returns {object}
 */
export function buildExportRow(doc, exportColumns, { mapRow, fallback = '-', rowContext } = {}) {
  const source = mapRow ? mapRow(doc, rowContext) : doc;
  const row = {};

  exportColumns.forEach((col) => {
    const { key, type, value: getValue, format } = col;
    const colFallback = col.fallback !== undefined ? col.fallback : fallback;
    const rawValue = getValue ? getValue(doc, rowContext) : source[key];

    if (format) {
      row[key] = format(rawValue, doc, rowContext);
    } else if (type === 'date') {
      row[key] = formatIsoDateCell(rawValue, colFallback);
    } else if (type === 'number') {
      row[key] = typeof rawValue === 'number' ? roundCurrency(rawValue) : colFallback;
    } else if (typeof rawValue === 'number') {
      row[key] = roundCurrency(rawValue);
    } else if (rawValue !== undefined && rawValue !== null && rawValue !== '') {
      row[key] = rawValue;
    } else {
      row[key] = colFallback;
    }
  });

  return row;
}

/**
 * Tracks numeric totals across exported rows and builds the bold footer row.
 *
 * Columns opt in by setting `total: true`. If the value to sum differs from the displayed
 * cell value (e.g. a row shows `'N.A.'` while still contributing a numeric value), provide
 * `totalValue(doc, context)` on the column definition.
 *
 * @param {object[]} exportColumns
 * @param {object} [options]
 * @param {string} [options.totalLabelKey] - Column key that receives `totalLabel`.
 * @param {string} [options.totalLabel='TOTAL']
 * @param {boolean} [options.onlyNonZero=false] - Emit empty string when a column sum is 0.
 */
export function createTotalsAccumulator(
  exportColumns,
  { totalLabelKey, totalLabel = 'TOTAL', onlyNonZero = false } = {}
) {
  const totaledColumns = exportColumns.filter((col) => Boolean(col.total));
  const totals = {};

  totaledColumns.forEach((col) => {
    totals[col.key] = 0;
  });

  return {
    hasTotals: totaledColumns.length > 0,

    add(doc, row, rowContext) {
      totaledColumns.forEach((col) => {
        const contribution = col.totalValue ? col.totalValue(doc, rowContext) : row[col.key];
        if (typeof contribution === 'number' && !Number.isNaN(contribution)) {
          totals[col.key] += contribution;
        }
      });
    },

    buildFooterRow() {
      const footer = {};
      exportColumns.forEach((col) => {
        const { key } = col;
        if (key === totalLabelKey) {
          footer[key] = totalLabel;
        } else if (col.total) {
          const sum = roundCurrency(totals[key]);
          footer[key] = onlyNonZero && sum === 0 ? '' : sum;
        } else {
          footer[key] = '';
        }
      });
      return footer;
    },
  };
}
