import {
  buildExportRow,
  toWorksheetColumns,
  resolveExportColumns,
  createTotalsAccumulator,
} from '../utils/excel-export-utils.js';

export const XLSX_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * Streams an Excel (.xlsx) workbook to an Express response using ExcelJS WorkbookWriter.
 *
 * Accepts either a Mongoose cursor (async iterable) or an in-memory array for `rows`.
 * Always sets response headers and worksheet columns before iterating, and commits both
 * worksheet and workbook on completion.
 *
 * @param {object} options
 * @param {import('express').Response} options.res
 * @param {string} options.fileName - Attachment filename (e.g. `'Invoices.xlsx'`).
 * @param {string} options.sheetName - Worksheet tab name (e.g. `'Invoices'`).
 * @param {Record<string, object>} options.columnMapping - Available columns keyed by frontend ID.
 * @param {string|string[]} [options.requestedColumns] - `req.query.columns`.
 * @param {string[]|object[]} [options.defaultColumns] - Fallback column IDs or definitions.
 * @param {Iterable<object>|AsyncIterable<object>} [options.rows=[]] - Cursor or array of source docs.
 * @param {function} [options.mapRow] - Optional `(doc, rowContext) => object` pre-mapper.
 * @param {function} [options.shouldIncludeRow] - Optional `(doc, rowContext) => boolean` filter.
 * @param {string} [options.totalLabelKey] - Column key for the `'TOTAL'` footer label.
 * @param {string} [options.totalLabel='TOTAL'] - Label text for the footer row.
 * @param {boolean} [options.onlyNonZeroTotals=false] - Omit `0` sums from the footer row.
 * @param {string} [options.fallback='-'] - Default fallback for empty cell values.
 * @param {object} [options.rowContext] - Extra context passed to row mappers/formatters.
 */
export async function streamExcelExport({
  res,
  fileName,
  sheetName,
  columnMapping,
  requestedColumns,
  defaultColumns,
  rows = [],
  mapRow,
  shouldIncludeRow,
  totalLabelKey,
  totalLabel = 'TOTAL',
  onlyNonZeroTotals = false,
  fallback = '-',
  rowContext,
}) {
  const exportColumns = resolveExportColumns(columnMapping, requestedColumns, defaultColumns);

  res.setHeader('Content-Type', XLSX_CONTENT_TYPE);
  res.setHeader('Content-Disposition', `attachment; filename=${fileName}`);

  const ExcelJS = await import('exceljs');
  const workbook = new ExcelJS.default.stream.xlsx.WorkbookWriter({
    stream: res,
    useStyles: true,
  });

  const worksheet = workbook.addWorksheet(sheetName);
  worksheet.columns = toWorksheetColumns(exportColumns);

  const totals = createTotalsAccumulator(exportColumns, {
    totalLabelKey,
    totalLabel,
    onlyNonZero: onlyNonZeroTotals,
  });

  let rowCount = 0;

  for await (const doc of rows) {
    if (shouldIncludeRow && !shouldIncludeRow(doc, rowContext)) {
      continue;
    }

    const row = buildExportRow(doc, exportColumns, { mapRow, fallback, rowContext });
    if (totals.hasTotals) {
      totals.add(doc, row, rowContext);
    }

    worksheet.addRow(row).commit();
    rowCount += 1;
  }

  if (totals.hasTotals && rowCount > 0) {
    const footerRow = worksheet.addRow(totals.buildFooterRow());
    footerRow.font = { bold: true };
    footerRow.commit();
  }

  worksheet.commit();
  await workbook.commit();
}
