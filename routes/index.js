import express from 'express';

import authRouter from '../entities/user/auth.routes.js';
import userRouter from '../entities/user/user.routes.js';
import tenantRouter from '../entities/tenant/tenant.routes.js';
import lookupRouter from '../entities/lookup/lookup.routes.js';
import driverRouter from '../entities/driver/driver.routes.js';
import fastagRouter from '../entities/fastag/fastag.routes.js';
import vehicleRouter from '../entities/vehicle/vehicle.routes.js';
import invoiceRouter from '../entities/invoice/invoice.routes.js';
import contractRouter from '../entities/contract/contract.routes.js';
import customerRouter from '../entities/customer/customer.routes.js';
import dashboardRouter from '../entities/dashboard/dashboard.routes.js';
import deploymentRouter from '../entities/deployment/deployment.routes.js';
import attendanceRouter from '../entities/attendance/attendance.routes.js';
import transporterRouter from '../entities/transporter/transporter.routes.js';
import vehicleRequestRouter from '../entities/vehicleRequest/vehicleRequest.routes.js';
import transporterAdvanceRouter from '../entities/transporterAdvance/transporterAdvance.routes.js';
import transporterPaymentRouter from '../entities/transporterPayment/transporterPayment.routes.js';

const router = express.Router();

router.use('/account', authRouter);
router.use('/tenants', tenantRouter);
router.use('/users', userRouter);
router.use('/dashboard', dashboardRouter);
router.use('/lookup', lookupRouter);
router.use('/fastag', fastagRouter);

router.use('/customers', customerRouter);
router.use('/transporters', transporterRouter);
router.use('/vehicles', vehicleRouter);
router.use('/drivers', driverRouter);
router.use('/contracts', contractRouter);

router.use('/vehicle-requests', vehicleRequestRouter);
router.use('/deployments', deploymentRouter);
router.use('/attendance', attendanceRouter);

router.use('/transporter-advances', transporterAdvanceRouter);
router.use('/invoices', invoiceRouter);
router.use('/transporter-payments', transporterPaymentRouter);

export default router;
