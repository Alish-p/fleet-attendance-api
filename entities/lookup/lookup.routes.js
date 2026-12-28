import express from 'express';
import asyncHandler from 'express-async-handler';

import { authenticate } from '../../middlewares/auth.js';
import { fetchGstDetails, normalizeGstCanonical } from '../../helpers/gst.js';

const router = express.Router();

router.get(
  '/gst/:gstin',
  authenticate,
  asyncHandler(async (req, res) => {
    const raw = await fetchGstDetails(req.params.gstin);
    return res.status(200).json(normalizeGstCanonical(raw));
  })
);

export default router;
