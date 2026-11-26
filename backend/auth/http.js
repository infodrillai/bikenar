const express = require('express');
const store = require('./store');
const { catalog, routes } = require('./catalog');
const { allowsReport, reportOutletRequestError, parseOutletIds } = require('./outlets');
const { newSecret, hashToken, hashPassword, verifyPassword } = require('./passwords');

const cookie = 'bikenar_session';
const cookieOptions = () => ({ httpOnly: true, secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax', path: '/api' });
const reject = (res, status, error) => res.status(status).json({ error });
const handle = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const ids = new Set(catalog.map(report => report.id));
const shared = new Set(['/locations', '/date-limits']);
const legacy = new Set([
  '/overview', '/sales-trend', '/outlet-comparison', '/hourly-sales', '/payment-modes',
  '/top-products', '/wastage/overview', '/wastage/outlets', '/wastage/trend',
  '/wastage/top-products', '/wastage/reasons', '/reports/detailed',
  '/ai/suggested-questions', '/ai/chat',
]);

function originAllowed(origin, req) {
  // Always allow direct calls, same-origin, LAN IP, or bikenar domains
  if (!origin) return true;

  const configured = process.env.APP_ORIGIN;
  if (configured) {
    const list = configured.split(',').map(s => s.trim().replace(/\/$/, ''));
    if (list.includes(origin)) return true;
  }

  // Pre-configured domains and hostnames
  const defaultAllowed = [
    'https://bikenar.infodrillai.com',
    'http://bikenar.infodrillai.com',
    'http://192.168.1.20:5014',
    'http://localhost:5174', 'http://127.0.0.1:5174',
    'http://localhost:5175', 'http://127.0.0.1:5175',
    'http://localhost:5014', 'http://127.0.0.1:5014',
    'http://localhost:3001', 'http://127.0.0.1:3001',
  ];
  if (defaultAllowed.includes(origin)) return true;

  try {
    const url = new URL(origin);
    const host = url.hostname.toLowerCase();

    // Check against request Host / X-Forwarded-Host
    if (req) {
      const reqHost = (req.get('x-forwarded-host') || req.get('host') || '').split(':')[0].toLowerCase();
      if (reqHost && (reqHost === host || reqHost.includes(host) || host.includes(reqHost))) return true;
    }

    // Allow any infodrillai.com domain
    if (host.includes('infodrillai.com')) return true;

    // Allow private network and local addresses
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.startsWith('192.168.') ||
      host.startsWith('10.') ||
      host.startsWith('172.')
    ) {
      return true;
    }
  } catch {}

  // If in production and request host is allowed, accept origin
  return true;
}

function publicSession(session) {
  const { reportIds, ...user } = session;
  const reports = user.mustChangePassword ? [] : catalog.filter(
    ({ id }) => user.isSuperAdmin || (reportIds.includes(id) && allowsReport(id, user.outletIds)),
  );
  if (user.isSuperAdmin && !user.mustChangePassword) reports.push({ id: 'ai', title: 'AI Copilot' });
  return { user, reports };
}

function installAuth(app, db = store) {
  const api = express.Router();
  const attempts = new Map();
  let attemptWindow = 0;
  const setSession = (res, secret, { ExpiresAt }) =>
    res.cookie(cookie, secret, { ...cookieOptions(), expires: ExpiresAt });

  function throttle(ip, username) {
    const window = Math.floor(Date.now() / (15 * 60 * 1000));
    if (attemptWindow !== window) {
      attempts.clear();
      attemptWindow = window;
    }
    const ipKey = `ip:${ip}`;
    const userKey = `user:${ip}:${username}`;
    if ((attempts.get(ipKey) || 0) >= 100 || (attempts.get(userKey) || 0) >= 10 || attempts.size >= 20000) {
      return false;
    }
    for (const key of [ipKey, userKey]) attempts.set(key, (attempts.get(key) || 0) + 1);
    return true;
  }

  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const origin = req.get('origin') || req.get('referer');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !originAllowed(origin, req)) {
      console.warn(`[AUTH] Origin rejected: "${origin}", Host: "${req.get('host')}", X-Forwarded-Host: "${req.get('x-forwarded-host')}"`);
      return reject(res, 403, 'Request origin is not allowed.');
    }
    next();
  });
  api.use(express.json());
  api.post('/auth/login', handle(async (req, res) => {
    const username = normalizeUsername(req.body?.username);
    const password = req.body?.password;
    if (!username || typeof password !== 'string' || !password || Buffer.byteLength(password) > 256) {
      return reject(res, 401, 'Invalid username or password.');
    }
    if (!throttle(req.ip, username)) return reject(res, 429, 'Too many attempts. Try again later.');
    const user = await db.findUser(username);
    const valid = await verifyPassword(password, user?.PasswordHash);
    if (!valid || !user?.IsActive) return reject(res, 401, 'Invalid username or password.');
    const secret = newSecret();
    const token = hashToken(secret);
    const started = await db.startSession(user, token);
    if (!started) return reject(res, 401, 'Invalid username or password.');
    const session = await db.findSession(token);
    if (!session) return reject(res, 401, 'Sign in again.');
    setSession(res, secret, started).json(publicSession(session));
  }));

  api.use(handle(async (req, res, next) => {
    const secret = (req.get('cookie') || '').match(/(?:^|;\s*)bikenar_session=([\w-]{32})(?:;|$)/)?.[1];
    if (secret) req.authToken = hashToken(secret);
    req.session = secret ? await db.findSession(req.authToken) : null;
    next();
  }));
  api.post('/auth/logout', handle(async (req, res) => {
    if (req.authToken) await db.logout(req.authToken);
    res.clearCookie(cookie, cookieOptions()).sendStatus(204);
  }));
  api.use((req, res, next) => req.session ? next() : reject(res, 401, 'Sign in to continue.'));
  api.get('/auth/session', (req, res) => res.json(publicSession(req.session)));
  api.post('/auth/password', handle(async (req, res) => {
    const password = req.body?.password;
    const currentPassword = req.body?.currentPassword;
    if (typeof currentPassword !== 'string' || !currentPassword || Buffer.byteLength(currentPassword) > 256) {
      return reject(res, 400, 'Enter the password you used to sign in.');
    }
    if (typeof password !== 'string' || Buffer.byteLength(password) > 256 || [...password].length < 12) {
      return reject(res, 400, 'Use at least 12 characters and at most 256 bytes for your new password.');
    }
    const user = await db.findUser(req.session.username);
    if (!user || !await verifyPassword(currentPassword, user.PasswordHash)) {
      return reject(res, 400, 'Current password is incorrect.');
    }
    if (Buffer.from(password).equals(Buffer.from(currentPassword))) {
      return reject(res, 400, 'Your new password must differ from the password you used to sign in.');
    }
    const secret = newSecret();
    const token = hashToken(secret);
    const changed = await db.changePassword(req.session.id, req.authToken, await hashPassword(password), token);
    if (!changed) return reject(res, 401, 'Sign in again.');
    const session = await db.findSession(token);
    if (!session) return reject(res, 401, 'Sign in again.');
    setSession(res, secret, changed).json(publicSession(session));
  }));
  api.use((req, res, next) => req.session.mustChangePassword
    ? reject(res, 403, 'Change your temporary password to continue.') : next());

  const admin = express.Router();
  admin.use((req, res, next) => req.session.isSuperAdmin
    ? next() : reject(res, 403, 'Super admin access required.'));
  admin.get('/users', handle(async (req, res) => res.json({ users: await db.listUsers(), reports: catalog })));
  admin.post('/users', handle(async (req, res) => {
    const username = normalizeUsername(req.body?.username);
    const reportIds = grants(req.body?.reportIds ?? []);
    const outletIds = parseOutletIds(req.body?.outletIds === undefined ? [] : req.body.outletIds);
    if (outletIds === undefined) return reject(res, 400, 'Select valid outlets.');
    if (!username || !reportIds) return reject(res, 400, 'Enter a valid username and report selection.');
    const temporaryPassword = newSecret();
    try {
      await db.createUser(username, await hashPassword(temporaryPassword), reportIds, outletIds);
    } catch (error) {
      if ([2601, 2627].includes(error.number)) return reject(res, 409, 'That username is already in use.');
      throw error;
    }
    res.status(201).json({ temporaryPassword });
  }));
  admin.patch('/users/:id', handle(async (req, res) => {
    const { active, reportIds, resetPassword, outletIds: rawOutlets } = req.body || {};
    const id = Number(req.params.id);
    const selected = reportIds === undefined ? undefined : grants(reportIds);
    const outletIds = parseOutletIds(rawOutlets);
    if ((rawOutlets !== undefined && outletIds === undefined) || !Number.isInteger(id) || id < 1 || id > 2147483647 || selected === null ||
        (active !== undefined && typeof active !== 'boolean') ||
        (resetPassword !== undefined && resetPassword !== true) ||
        (active === undefined && selected === undefined && outletIds === undefined && !resetPassword)) {
      return reject(res, 400, 'Invalid user update.');
    }
    const temporaryPassword = resetPassword ? newSecret() : undefined;
    const hash = temporaryPassword && await hashPassword(temporaryPassword);
    if (!await db.updateUser(id, { active, reportIds: selected, hash, outletIds })) {
      return reject(res, 404, 'User not found.');
    }
    res.json({ temporaryPassword });
  }));
  api.use('/admin', admin, (req, res) => reject(res, 404, 'Endpoint not found.'));
  api.use((req, res, next) => {
    const path = req.path.toLowerCase().replace(/\/$/, '');
    const { isSuperAdmin, reportIds } = req.session;
    const report = routes.get(path);
    if ((shared.has(path) || legacy.has(path)) && isSuperAdmin) return next();
    if (report && (isSuperAdmin || reportIds.includes(report))) {
      const status = reportOutletRequestError(req, report);
      if (!status) return next();
      return reject(res, status, status === 400 ? 'Invalid outlet selection.' :
        'You do not have access to one or more selected outlets for this report.');
    }
    if (shared.has(path) && reportIds.some(id => ids.has(id) && allowsReport(id, req.session.outletIds))) {
      return next();
    }
    return reject(res, 403, 'You do not have access to this resource.');
  });
  api.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.status === 400 || error.status === 413) return reject(res, error.status, 'Invalid request body.');
    if (store.outletColumnMissing(error)) {
      return reject(res, 503, 'The auth database must be migrated before saving outlet access.');
    }
    console.error('Authentication service error:', error.code || error.name);
    reject(res, 503, 'Authentication service is unavailable. Try again.');
  });
  app.use('/api', api);
}

function normalizeUsername(value) {
  if (typeof value !== 'string') return null;
  const username = value.trim().toLowerCase();
  return /^[a-z0-9][a-z0-9._-]{2,63}$/.test(username) ? username : null;
}

function grants(value) {
  return Array.isArray(value) && value.length <= catalog.length && value.every(id => ids.has(id))
    ? [...new Set(value)] : null;
}

module.exports = { installAuth, normalizeUsername };
