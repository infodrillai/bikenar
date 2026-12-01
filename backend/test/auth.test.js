const assert = require('node:assert/strict');
const { once } = require('node:events');
const { test } = require('node:test');
const express = require('express');
const { installAuth } = require('../auth/http');
const { catalog, routes } = require('../auth/catalog');
const { hashPassword } = require('../auth/passwords');

test('all registered report endpoints have a grant or an explicit legacy policy', () => {
  const app = require('../server');
  const registered = new Set(app._router.stack.map(layer => layer.route?.path));
  for (const route of registered) {
    if (route?.startsWith('/api/reports/') && route !== '/api/reports/detailed') {
      assert.ok(routes.has(route.slice(4)), route);
    }
  }
  for (const path of routes.keys()) assert.ok(registered.has('/api' + path), path);
});

test('production accepts configured origins and checks the Referer fallback', async t => {
  const publicOrigin = 'https://bikenar.infodrillai.com';
  const lanOrigin = 'http://192.168.1.20:5014';
  const app = express();
  const originalOrigin = process.env.APP_ORIGIN;
  const originalNodeEnv = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = 'production';
    process.env.APP_ORIGIN = 'https://bikenar.infodrillai.com/login';
    assert.throws(() => installAuth(express(), {}), /APP_ORIGIN/);
    process.env.APP_ORIGIN = publicOrigin + ', ' + lanOrigin + '/';
    installAuth(app, {});
  } finally {
    if (originalOrigin === undefined) delete process.env.APP_ORIGIN;
    else process.env.APP_ORIGIN = originalOrigin;
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
  }

  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const post = headers => fetch('http://127.0.0.1:' + server.address().port + '/api/auth/logout', {
    method: 'POST', headers,
  });

  assert.equal((await post({ Origin: publicOrigin })).status, 204);
  assert.equal((await post({ Origin: lanOrigin })).status, 204);
  assert.equal((await post({ Referer: publicOrigin + '/dashboard?tab=reports' })).status, 204);
  assert.equal((await post({})).status, 403);
  assert.equal((await post({
    Origin: 'https://unlisted.example', Referer: publicOrigin, 'X-Forwarded-Host': 'unlisted.example',
  })).status, 403);
});

test('session lifecycle and report permissions over HTTP', async t => {
  const initial = 'temporary-password';
  const users = new Map([['admin', { Id: 1, Username: 'admin', PasswordHash: await hashPassword(initial),
    IsSuperAdmin: true, IsActive: true, MustChangePassword: true, reportIds: [] }]]);
  const sessions = new Map();
  const tokenKey = token => token.toString('hex');
  const userFor = id => [...users.values()].find(user => user.Id === id);
  const revoke = id => {
    for (const [token, session] of sessions) if (session.id === id) sessions.delete(token);
  };
  const db = {
    findUser: async username => users.get(username),
    startSession: async (user, token) => {
      const expiresAt = new Date(Date.now() + 28800000);
      sessions.set(tokenKey(token), { id: user.Id, expiresAt });
      return { ExpiresAt: expiresAt };
    },
    findSession: async token => {
      const session = sessions.get(tokenKey(token));
      const user = userFor(session?.id);
      if (!user?.IsActive || session.expiresAt <= Date.now()) return null;
      return { ...session, username: user.Username, isSuperAdmin: user.IsSuperAdmin,
        mustChangePassword: user.MustChangePassword, reportIds: user.reportIds, outletIds: user.outletIds };
    },
    logout: async token => sessions.delete(tokenKey(token)),
    changePassword: async (id, token, hash, nextToken) => {
      revoke(id);
      const user = userFor(id);
      user.PasswordHash = hash;
      user.MustChangePassword = false;
      return db.startSession(user, nextToken);
    },
    listUsers: async () => [],
    createUser: async (username, hash, reportIds, outletIds) => {
      if (users.has(username)) throw Object.assign(new Error(), { number: 2627 });
      users.set(username, { Id: users.size + 1, Username: username, PasswordHash: hash,
        IsActive: true, MustChangePassword: true, reportIds, outletIds });
    },
    updateUser: async (id, { active, hash, reportIds, outletIds }) => {
      const user = userFor(id);
      if (!user || user.IsSuperAdmin) return false;
      if (typeof active === 'boolean') user.IsActive = active;
      if (hash) {
        user.PasswordHash = hash;
        user.MustChangePassword = true;
      }
      if (reportIds) user.reportIds = reportIds;
      if (outletIds !== undefined) user.outletIds = outletIds;
      if (hash || active === false) revoke(id);
      return true;
    },
  };
  const app = express();
  installAuth(app, db);
  app.all('/api/*', (req, res) => res.json({ served: true }));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const origin = process.env.APP_ORIGIN?.split(',')[0].trim().replace(/\/$/, '') || 'http://localhost:5174';
  const client = () => {
    let cookie = '';
    return async (path, { method = 'GET', body, status = 200, from = origin } = {}) => {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/${path}`, {
        method, headers: { Origin: from, Cookie: cookie, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
      });
      const setCookie = response.headers.get('set-cookie');
      if (setCookie) {
        assert.match(setCookie, /HttpOnly.*SameSite=Lax/);
        cookie = setCookie.split(';')[0];
      }
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.equal(response.status, status, `${method} ${path}`);
      return response.status === 204 ? null : response.json();
    };
  };
  const admin = client();
  const staff = client();
  const login = (actor, username, password, status = 200) =>
    actor('auth/login', { method: 'POST', body: { username, password }, status });
  const change = (actor, currentPassword) =>
    actor('auth/password', { method: 'POST', body: { currentPassword, password: 'a-new-password-123' } });
  const patch = (body, id = 2, status = 200) => admin(`admin/users/${id}`, { method: 'PATCH', body, status });

  await staff('reports/channel-matrix/export', { status: 401 });
  await admin('auth/login', { method: 'POST', from: 'https://wrong.example', status: 403 });
  assert.equal((await login(admin, 'admin', initial)).user.mustChangePassword, true);
  await admin('admin/users', { status: 403 });
  const rejectChange = body => admin('auth/password', { method: 'POST', body, status: 400 });
  assert.equal((await rejectChange({ password: 'a-new-password-123' })).error,
    'Enter the password you used to sign in.');
  assert.equal((await rejectChange({ currentPassword: 'wrong-password', password: 'a-new-password-123' })).error,
    'Current password is incorrect.');
  assert.equal((await rejectChange({ currentPassword: initial, password: initial })).error,
    'Your new password must differ from the password you used to sign in.');
  for (const password of ['😀'.repeat(11), '😀'.repeat(64) + 'a']) {
    assert.equal((await rejectChange({ currentPassword: initial, password })).error,
      'Use at least 12 characters and at most 256 bytes for your new password.');
  }
  assert.equal((await change(admin, initial)).reports.length, catalog.length + 1);
  await admin('ai/chat', { method: 'POST' });
  await patch({ active: false }, 1, 404);
  const create = { method: 'POST', body: { username: 'staff', isSuperAdmin: true, outletIds: null } };
  const { temporaryPassword } = await admin('admin/users', { ...create, status: 201 });
  await admin('admin/users', { ...create, status: 409 });
  assert.equal(Boolean((await login(staff, 'staff', temporaryPassword)).user.isSuperAdmin), false);
  await staff('reports/channel-matrix', { status: 403 });
  assert.deepEqual((await change(staff, temporaryPassword)).reports, []);
  await staff('locations', { status: 403 });
  await staff('admin/users', { status: 403 });
  await patch({ reportIds: ['matrix'] });
  assert.deepEqual((await staff('auth/session')).reports.map(report => report.id), ['matrix']);
  await staff('locations');
  for (const method of ['GET', 'POST']) {
    await staff('reports/channel-matrix', { method });
    await staff('reports/channel-matrix/export', { method });
  }
  await patch({ outletIds: [17, 15, 17], reportIds: ['matrix', 'factory-summary', 'outlet-summary'] });
  const restrictedSession = await staff('auth/session');
  assert.deepEqual(restrictedSession.user.outletIds, [15, 17]);
  assert.deepEqual(restrictedSession.reports.map(report => report.id), ['matrix', 'outlet-summary']);
  for (const suffix of ['', '/export']) {
    const path = `reports/channel-matrix${suffix}`;
    await staff(`${path}?locationId=17`);
    await staff(`${path}?locationId=15,17`);
    await staff(`${path}?locationId=15,19`, { status: 403 });
    for (const query of ['', '?locationId=all', '?locationId=19', '?locationId=15&locationId=19',
      '?locationId%5B%5D=15', '?locationId=15extra']) {
      await staff(path + query, { status: 403 });
    }
    await staff(path, { method: 'POST', body: { locationId: 15 } });
    await staff(path, { method: 'POST', body: { locationId: '15,17' } });
    await staff(path, { method: 'POST', body: { locationId: '15,19' }, status: 403 });
    await staff(`${path}?locationId=15`, { method: 'POST', body: { locationId: 19 }, status: 403 });
  }
  await staff('reports/outlet-summary');
  await staff('reports/outlet-summary/export?locationId=15,17');
  await staff('reports/outlet-summary/export?locationId=19', { status: 403 });
  await admin('reports/channel-matrix?locationId=15,all', { status: 400 });
  await staff('reports/factory-summary/export', { status: 403 });
  await patch({ outletIds: ['15'] }, 2, 400);
  await patch({ outletIds: [] });
  assert.deepEqual((await staff('auth/session')).reports, []);
  await staff('locations', { status: 403 });
  await staff('reports/channel-matrix?locationId=15', { status: 403 });
  await staff('reports/outlet-summary/export', { status: 403 });
  await patch({ outletIds: null, reportIds: ['matrix'] });

  await staff('reports/detailed?type=outlet-summary', { status: 403 });
  await staff('ai/chat', { method: 'POST', status: 403 });
  await patch({ reportIds: ['daily-purchase'] });
  await staff('reports/channel-matrix/export', { method: 'POST', status: 403 });
  await staff('reports/daily-purchase/export');
  await staff('reports/monthly-purchase/export', { status: 403 });
  await patch({ active: false });
  await staff('auth/session', { status: 401 });
  await login(staff, 'staff', 'a-new-password-123', 401);
  await patch({ active: true });
  await login(staff, 'staff', 'a-new-password-123');
  const reset = await patch({ resetPassword: true });
  await staff('auth/session', { status: 401 });
  await login(staff, 'staff', 'a-new-password-123', 401);
  assert.equal((await login(staff, 'staff', reset.temporaryPassword)).user.mustChangePassword, true);
  await change(staff, reset.temporaryPassword);
  for (const session of sessions.values()) if (session.id === 2) session.expiresAt = new Date(0);
  await staff('auth/session', { status: 401 });
  await login(staff, 'staff', 'a-new-password-123');
  await staff('auth/logout', { method: 'POST', status: 204 });
  assert.ok([...sessions.values()].every(session => session.id !== 2 || session.expiresAt <= Date.now()));
  await staff('auth/session', { status: 401 });
});
