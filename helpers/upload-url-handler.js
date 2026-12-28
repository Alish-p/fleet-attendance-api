import asyncHandler from 'express-async-handler';

import { generateUploadUrl } from '../services/s3.service.js';

/**
 * Creates an Express handler for standard tenant-scoped presigned S3 upload URLs.
 * Preserves the `{ contentType, fileExtension }` query contract and `{ key, uploadUrl, publicUrl }` response.
 *
 * @param {object} options
 * @param {string} options.entityType - S3 entity folder (e.g. 'drivers', 'subtrips').
 * @param {string} options.subFolder - S3 subfolder (e.g. 'documents', 'photos', 'epod').
 * @param {string} options.fileNamePrefix - Filename prefix (e.g. 'driver', 'subtrip').
 * @param {string} [options.logLabel] - Human-readable label for error logs.
 * @param {function} [options.resolveContext] - Optional async `(req, res) => { tenantId, id } | null` for non-auth routes.
 */
export function createUploadUrlHandler({
  entityType,
  subFolder,
  fileNamePrefix,
  logLabel,
  resolveContext,
}) {
  const label = logLabel || `${fileNamePrefix} ${subFolder}`;

  return asyncHandler(async (req, res) => {
    const { contentType, fileExtension } = req.query;

    if (!contentType || !fileExtension) {
      return res.status(400).json({ message: 'contentType and fileExtension are required' });
    }

    let tenantId = String(req.tenant);
    let id;

    if (resolveContext) {
      const ctx = await resolveContext(req, res);
      if (!ctx) return undefined;
      tenantId = String(ctx.tenantId);
      ({ id } = ctx);
    }

    try {
      const result = await generateUploadUrl({
        tenantId,
        contentType,
        fileExtension,
        pattern: 'standard',
        entityType,
        subFolder,
        fileNamePrefix,
        id,
      });

      return res.status(200).json(result);
    } catch (err) {
      console.error({ error: err, label, entityType, subFolder }, 'Failed to create upload url');
      return res.status(500).json({ message: 'Failed to create upload URL', error: err.message });
    }
  });
}
