const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const compression = require('compression');
const path = require('path');
const env = require('./config/env');
const logger = require('./config/logger');
const { globalLimiter } = require('./middleware/rateLimit');
const { notFound, errorHandler } = require('./middleware/error');
const { success } = require('./utils/apiResponse');

const app = express();

// The API runs behind a single trusted hosting proxy in production.
if (!env.isDev) app.set('trust proxy', 1);

// ── CORS allowlist ──────────────────────────────────────────
const rawOrigins =
  process.env.FRONTEND_URLS ||
  process.env.FRONTEND_URL ||
  'http://localhost:5173';

const ALLOWED_ORIGINS = rawOrigins
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (ALLOWED_ORIGINS.includes(origin)) return callback(null, true);
      logger.warn('CORS blocked: ' + origin);
      callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
  })
);
app.use(compression());
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: false, limit: '2mb' }));
app.use(
  morgan(env.isDev ? 'dev' : 'combined', {
    stream: { write: (message) => logger.info(message.trim()) },
  })
);
app.use('/uploads', express.static(path.join(process.cwd(), env.uploads.dir)));
app.use('/api', globalLimiter);

app.get('/health', (req, res) =>
  res.json({
    status: 'ok',
    service: 'bravevest-api',
    time: new Date().toISOString(),
  })
);
app.get('/api', (req, res) =>
  success(res, { name: 'BraveVest API', version: '0.1.0' })
);

// ── Module mounts ──────────────────────────────────────────
app.use('/api/dashboard', require('./modules/dashboard/dashboard.routes'));
app.use('/api/auth', require('./modules/auth/auth.routes'));
app.use('/api/auth/otp', require('./modules/auth/otp.routes'));
app.use('/api/kyc', require('./modules/kyc/kyc.routes'));
app.use('/api/projects', require('./modules/projects/projects.routes'));
app.use('/api/investments', require('./modules/investments/investments.routes'));
app.use('/api/payments', require('./modules/payments/payments.routes'));
app.use('/api/users', require('./modules/users/users.routes'));
app.use('/api/groups', require('./modules/groups/groups.routes'));
app.use('/api/goals', require('./modules/goals/goals.routes'));
app.use('/api/streaks', require('./modules/streaks/streaks.routes'));
app.use('/api/insights', require('./modules/insights/insights.routes'));
app.use('/api/referrals', require('./modules/referrals/referrals.routes'));
app.use('/api/admin', require('./modules/admin/admin.routes'));
app.use('/api/admin/submissions', require('./modules/admin/submissions.routes'));
app.use('/api/admin/promotions', require('./modules/admin/promotions.routes'));

app.use('/api/funding', require('./modules/funding/commitment.routes'));
app.use('/api/funding', require('./modules/funding/funding.routes'));
app.use('/api/contact', require('./modules/contact/contact.routes'));
app.use('/api/wallet', require('./modules/wallet/wallet.routes'));
app.use('/api/investor/year-in-review', require('./modules/investor/yearInReview.routes'));
app.use('/api/notifications', require('./modules/notifications/notifications.routes'));
app.use('/api/currency', require('./modules/currency/currency.routes'));
app.use('/api/funding', require('./modules/funding/notes.routes'));
app.use('/api/chat', require('./modules/chat/chat.routes'));
app.use('/api/stories', require('./modules/stories/stories.routes'));

app.use(notFound);
app.use(errorHandler);

module.exports = app;
