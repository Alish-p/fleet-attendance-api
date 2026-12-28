# FleetAttend API (`fleet-attendance-api`)

Dedicated fleet deployment, daily vehicle attendance, and monthly slab billing backend (Node.js, Express 5, MongoDB/Mongoose, Zod).

## Modules
- **Auth & Multi-Tenancy**: JWT auth, tenant memberships & role permissions (`scrypt` password hashing)
- **Masters**: Customers, Transporters, Vehicles, Drivers, Users, Company Settings
- **Contracts**: Customer & Transporter monthly KM/hour rate slabs with optional city/hub, billing basis (`full` / `prorata`), and extra-hour basis (`daily` / `monthly`)
- **Operations**: Client Requests (`REQ-*`), Vehicle Deployments (`DEP-*`, with mid-month vehicle replacement history), Daily Attendance Logs (unique per slot + day, odometer continuity, bulk save, monthly matrix)
- **Billing**: Customer Monthly Slab Invoices, Transporter Monthly Slab Payments (with auto-deducted `Pending` → `Recovered` advances), double-billing prevention via `customerInvoiceId` / `transporterPaymentId` on `AttendanceLog`, cancel/delete rollback
- **Dashboard**: Active deployments, today's attendance, unbilled days, month-to-date margin per deployment

## Setup
```bash
cp .env.example .env
npm install
npm run server
```
Default port: `5002`. Health check: `GET /health`.
