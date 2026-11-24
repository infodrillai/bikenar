require('dotenv').config();
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { connect, query, transaction, revoke } = require('./store');
const { newSecret, hashPassword } = require('./passwords');
const { normalizeUsername } = require('./http');

async function main() {
  const [command, name] = process.argv.slice(2);
  const username = normalizeUsername(name);
  if (command !== 'migrate' && command !== 'recover' && !(command === 'setup' && username)) {
    throw new Error('Use: node auth/setup.js setup <username> | migrate | recover');
  }
  const pool = await connect({ operator: true });
  try {
    if (command === 'setup' || command === 'migrate') {
      for (const file of ['001.sql', '002.sql']) {
        await pool.request().batch(await readFile(join(__dirname, file), 'utf8'));
      }
      if (command === 'migrate') {
        console.log('Auth schema is up to date.');
        return;
      }
    }
    const temporaryPassword = newSecret();
    const hash = await hashPassword(temporaryPassword);
    const account = await transaction(async tx => {
      if (command === 'setup') {
        const { recordset } = await query({ username, hash }, `
          INSERT dbo.AuthUsers (Username, PasswordHash, IsSuperAdmin)
          OUTPUT inserted.Username
          SELECT @username, @hash, 1 WHERE NOT EXISTS (
            SELECT 1 FROM dbo.AuthUsers WITH (UPDLOCK, HOLDLOCK) WHERE IsSuperAdmin = 1
          )`, tx);
        if (!recordset.length) throw new Error('Super admin already exists. Use recover to reset its password.');
        return recordset[0].Username;
      }
      const { recordset } = await query({ hash }, `
        UPDATE dbo.AuthUsers SET PasswordHash = @hash, MustChangePassword = 1
        OUTPUT inserted.Id, inserted.Username WHERE IsSuperAdmin = 1`, tx);
      if (!recordset.length) throw new Error('Run setup to create the super admin first.');
      await revoke(recordset[0].Id, tx);
      return recordset[0].Username;
    }, pool);
    console.log(`Super admin: ${account}\nTemporary password: ${temporaryPassword}`);
  } finally {
    await pool.close();
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
