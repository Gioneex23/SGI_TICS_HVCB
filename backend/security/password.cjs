const { randomBytes, scrypt: deriveKey, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');

const scrypt = promisify(deriveKey);

async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = await scrypt(password, salt, 64);
  return `${salt}:${hash.toString('hex')}`;
}

async function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(':');
  const candidate = await scrypt(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

module.exports = { hashPassword, verifyPassword };
