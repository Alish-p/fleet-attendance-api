import express from 'express';
import { z } from 'zod';

import validate from '../../middlewares/validate.js';
import { authenticate } from '../../middlewares/auth.js';
import {
  getUser,
  loginUser,
  switchTenant,
  changePassword,
  registerBootstrap,
} from './auth.controller.js';

const router = express.Router();

const registerSchema = z.object({
  body: z.object({
    companyName: z.string().min(2),
    address: z.object({
      line1: z.string().min(2),
      line2: z.string().optional(),
      city: z.string().min(2),
      state: z.string().min(2),
      pincode: z.string().min(4),
    }),
    contactDetails: z
      .object({
        email: z.string().email(),
        phone: z.string().optional(),
        website: z.string().optional(),
      })
      .optional(),
    legalInfo: z
      .object({
        gstNumber: z.string().optional(),
        panNumber: z.string().optional(),
      })
      .optional(),
    name: z.string().min(2),
    email: z.string().email(),
    mobile: z.string().min(8),
    password: z.string().min(6),
  }),
});

router.post('/register', validate(registerSchema), registerBootstrap);
router.post('/login', loginUser);
router.get('/my-account', authenticate, getUser);
router.post('/change-password', authenticate, changePassword);
router.post('/switch-tenant', authenticate, switchTenant);

export default router;
