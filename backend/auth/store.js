const sql = require('mssql');

function connect({ operator = false } = {}) {
  const prefix = operator ? 'AUTH_DB_OPERATOR_' : 'AUTH_DB_';
  const { AUTH_DB_NAME: database, AUTH_DB_SERVER: server } = process.env;
  const user = process.env[prefix + 'USER'];
  const password = process.env[prefix + 'PASSWORD'];
  if (!database || database.toLowerCase() === (process.env.DB_NAME || 'FR8HODB').toLowerCase() ||
      !server || !user || !password) {
    throw new Error('Configure a separate auth database, server, username and password.');
  }
  return new sql.ConnectionPool({
    server, database, user, password,
    port: Number(process.env.AUTH_DB_PORT || 1433),
    options: { encrypt: true, trustServerCertificate: process.env.AUTH_DB_TRUST_CERTIFICATE === 'true' },
  }).connect();
}

let connection;
const pool = async () => connection ||= connect().catch(error => {
  connection = undefined;
  throw error;
});

const bind = (request, values) => {
  for (const [name, value] of Object.entries(values)) request.input(name, value);
  return request;
};

async function query(values, statement, source) {
  const db = source || await pool();
  return bind(db.request(), values).query(statement);
}

const outletColumnMissing = error => error.number === 207 && /\bOutletScope\b/.test(error.message);

async function readOutletScope(values, statement) {
  try {
    return await query(values, statement);
  } catch (error) {
    if (!outletColumnMissing(error)) throw error;
    // Version 1 had report grants only, so existing users had access to all outlets.
    return query(values, statement.replace('u.OutletScope', 'CAST(NULL AS nvarchar(max))'));
  }
}

async function transaction(work, source) {
  const db = source || await pool();
  const tx = db.transaction();
  await tx.begin();
  try {
    const result = await work(tx);
    await tx.commit();
    return result;
  } catch (error) {
    await tx.rollback().catch(() => {});
    throw error;
  }
}

async function findUser(username) {
  const result = await query({ username }, 'SELECT * FROM dbo.AuthUsers WHERE Username = @username');
  return result.recordset[0];
}

async function findSession(token) {
  const { recordset } = await readOutletScope({ token }, `
    SELECT u.Id, u.Username, u.IsSuperAdmin, u.MustChangePassword, s.ExpiresAt, u.OutletScope AS outletScope, g.ReportId
    FROM dbo.AuthSessions s
    JOIN dbo.AuthUsers u ON u.Id = s.UserId
    LEFT JOIN dbo.AuthGrants g ON g.UserId = u.Id
    WHERE s.TokenHash = @token AND s.ExpiresAt > SYSUTCDATETIME() AND u.IsActive = 1`);
  if (!recordset.length) return null;
  const { Id: id, Username: username, IsSuperAdmin: isSuperAdmin,
    MustChangePassword: mustChangePassword, ExpiresAt: expiresAt } = recordset[0];
  return { id, username, isSuperAdmin, mustChangePassword, expiresAt, outletIds: JSON.parse(recordset[0].outletScope),
    reportIds: recordset.map(row => row.ReportId).filter(Boolean) };
}

async function startSession(user, token) {
  return transaction(async tx => {
    const result = await query({ id: user.Id, hash: user.PasswordHash, token }, `
      INSERT dbo.AuthSessions (TokenHash, UserId, ExpiresAt)
      OUTPUT inserted.ExpiresAt
      SELECT @token, Id, DATEADD(hour, 8, SYSUTCDATETIME())
      FROM dbo.AuthUsers WITH (UPDLOCK) WHERE Id = @id AND IsActive = 1
        AND PasswordHash COLLATE Latin1_General_100_BIN2 = @hash`, tx);
    await query({}, 'DELETE TOP (100) FROM dbo.AuthSessions WHERE ExpiresAt <= SYSUTCDATETIME()', tx);
    return result.recordset[0];
  });
}

const logout = token => query({ token }, 'DELETE FROM dbo.AuthSessions WHERE TokenHash = @token');
const revoke = (id, tx) => query({ id }, 'DELETE FROM dbo.AuthSessions WHERE UserId = @id', tx);

async function changePassword(id, token, hash, replacement) {
  return transaction(async tx => {
    const result = await query({ id, token, hash, replacement }, `
      UPDATE dbo.AuthUsers WITH (UPDLOCK) SET PasswordHash = @hash, MustChangePassword = 0
      WHERE Id = @id AND IsActive = 1 AND EXISTS (
        SELECT 1 FROM dbo.AuthSessions WHERE TokenHash = @token AND UserId = @id
          AND ExpiresAt > SYSUTCDATETIME()
      )`, tx);
    if (!result.rowsAffected[0]) return null;
    await revoke(id, tx);
    const { recordset } = await query({ id, replacement }, `
      INSERT dbo.AuthSessions (TokenHash, UserId, ExpiresAt) OUTPUT inserted.ExpiresAt
      VALUES (@replacement, @id, DATEADD(hour, 8, SYSUTCDATETIME()))`, tx);
    return recordset[0];
  });
}

async function listUsers() {
  const { recordset } = await readOutletScope({}, `
    SELECT u.Id AS id, u.Username AS username, u.IsActive AS active,
      u.MustChangePassword AS mustChangePassword, u.OutletScope AS outletScope, g.ReportId AS reportId
    FROM dbo.AuthUsers u LEFT JOIN dbo.AuthGrants g ON g.UserId = u.Id
    WHERE u.IsSuperAdmin = 0 ORDER BY u.Username, g.ReportId`);
  const users = new Map();
  for (const { reportId, outletScope, ...row } of recordset) {
    if (!users.has(row.id)) users.set(row.id, { ...row, outletIds: JSON.parse(outletScope), reportIds: [] });
    if (reportId) users.get(row.id).reportIds.push(reportId);
  }
  return [...users.values()];
}

async function replaceGrants(id, reportIds, tx) {
  await query({ id }, 'DELETE FROM dbo.AuthGrants WHERE UserId = @id', tx);
  for (const reportId of reportIds) {
    await query({ id, reportId }, 'INSERT dbo.AuthGrants (UserId, ReportId) VALUES (@id, @reportId)', tx);
  }
}

async function createUser(username, hash, reportIds, outletIds) {
  return transaction(async tx => {
    const { recordset } = await query({ username, hash, outletScope: outletIds === null ? null : JSON.stringify(outletIds) }, `
      INSERT dbo.AuthUsers (Username, PasswordHash, OutletScope) OUTPUT inserted.Id
      VALUES (@username, @hash, @outletScope)`, tx);
    await replaceGrants(recordset[0].Id, reportIds, tx);
  });
}

async function updateUser(id, { active, reportIds, hash, outletIds }) {
  return transaction(async tx => {
    const { recordset } = await query({ id }, `
      SELECT Id FROM dbo.AuthUsers WITH (UPDLOCK) WHERE Id = @id AND IsSuperAdmin = 0`, tx);
    if (!recordset.length) return false;
    if (reportIds) await replaceGrants(id, reportIds, tx);
    if (outletIds !== undefined) {
      await query({ id, outletScope: outletIds === null ? null : JSON.stringify(outletIds) },
        'UPDATE dbo.AuthUsers SET OutletScope = @outletScope WHERE Id = @id', tx);
    }
    if (typeof active === 'boolean') {
      await query({ id, active }, 'UPDATE dbo.AuthUsers SET IsActive = @active WHERE Id = @id', tx);
      if (!active) await revoke(id, tx);
    }
    if (hash) {
      await query({ id, hash }, 'UPDATE dbo.AuthUsers SET PasswordHash = @hash, MustChangePassword = 1 WHERE Id = @id', tx);
      await revoke(id, tx);
    }
    return true;
  });
}

module.exports = { connect, query, transaction, revoke, findUser, findSession, startSession,
  logout, changePassword, listUsers, createUser, updateUser, outletColumnMissing };
