/* eslint-disable no-unused-vars */
import 'dotenv/config';
import cors from 'cors';
import helmet from 'helmet';
import express from 'express';
import compression from 'compression';
import rateLimit from 'express-rate-limit';

import routes from './routes/index.js';
import { errorHandler } from './middlewares/ErrorHandler.js';

import connectDB from './config/db.js';

const app = express();
const port = process.env.PORT || 5002;

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

const defaultOrigins = ['http://localhost:3032', 'http://localhost:5173', 'https://fleet-attendance-api.onrender.com'];
const envOrigins = process.env.CORS_ORIGINS
  ? process.env.CORS_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean)
  : defaultOrigins;

app.use(
  cors({
    origin: envOrigins,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  })
);

app.set('query parser', 'extended');
app.use(compression());
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ limit: '2mb', extended: true }));

connectDB();

app.use(
  rateLimit({
    windowMs: 2 * 60 * 1000,
    max: 300,
    message: 'Too many requests from this device, please try again later.',
    headers: true,
  })
);

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', service: 'fleet-attendance-api' });
});

app.use('/api', routes);

app.use((req, res, next) => {
  if (req.path.startsWith('/api')) {
    return res.status(404).json({ message: 'Route not found' });
  }
  return next();
});

app.use(errorHandler);

app.listen(port, () => {
  console.log(`fleet-attendance-api started on port ${port}`);
});
