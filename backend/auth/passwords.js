const { createHash, randomBytes, scrypt, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');

const derive = promisify(scrypt);
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const dummyHash = '0'.repeat(32) + ':' + '0'.repeat(64);
const newSecret = () => randomBytes(24).toString('base64url');
const hashToken = token => createHash('sha256').update(token).digest();

async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const key = await derive(password, salt, 32, options);
  return `${salt}:${key.toString('hex')}`;
}

async function verifyPassword(password, hash = dummyHash) {
  const [salt, key] = hash.split(':');
  return timingSafeEqual(await derive(password, salt, 32, options), Buffer.from(key, 'hex'));
}

module.exports = { newSecret, hashToken, hashPassword, verifyPassword };
