'use strict';

// Credencial de dispositivo: o servidor gera o segredo, guarda apenas o hash e passa a
// exigi-lo depois do primeiro uso. Players antigos (que nunca enviam o segredo) continuam
// funcionando ate o modo strict ser ligado (TECPLAY_DEVICE_AUTH=strict).
const crypto = require('node:crypto');
const { get, run, nowIso } = require('./db');

const UUID_MAX = 80;
const normalizeUuid = (value) => String(value ?? '').trim().slice(0, UUID_MAX);
const hashSecret = (secret) => crypto.createHash('sha256').update(secret).digest('hex');
const newSecret = () => crypto.randomBytes(32).toString('base64url');

function secretFromRequest(req) {
  const match = /^Device ([A-Za-z0-9_-]{1,200})$/.exec(String(req.get('authorization') || ''));
  return match ? match[1] : (req.get('authorization') ? '' : null);
}

function secretMatches(device, secret) {
  if (!device.secret_hash || !secret) return false;
  return crypto.timingSafeEqual(Buffer.from(hashSecret(secret), 'hex'), Buffer.from(device.secret_hash, 'hex'));
}

function reject(res) {
  return res.status(401).json({ success: false, code: 'DEVICE_AUTH_REQUIRED', message: 'Credencial do dispositivo ausente ou inválida.' });
}

function createDeviceAuth(db, { mode } = {}) {
  const strict = mode === 'strict';

  async function markConfirmed(device) {
    if (device.secret_confirmed_at) return;
    await run(db, 'UPDATE devices SET secret_confirmed_at = ? WHERE id = ?', [nowIso(), device.id]);
  }

  // Para rotas que leem ou gravam dados de um dispositivo existente.
  async function requireDevice(req, res, next) {
    const source = req.params.deviceUuid !== undefined ? req.params : (req.body || {});
    const uuid = normalizeUuid(source.deviceUuid);
    source.deviceUuid = uuid; // o handler precisa consultar exatamente o mesmo valor verificado aqui
    const device = uuid ? await get(db, 'SELECT * FROM devices WHERE device_uuid = ?', [uuid]) : null;
    if (!device) return next();
    // Sem hash no banco (dispositivo legado ou base restaurada) o segredo enviado nao tem com o que ser comparado.
    const secret = device.secret_hash ? secretFromRequest(req) : null;
    if (secretMatches(device, secret)) { await markConfirmed(device); return next(); }
    if (strict || secret !== null || device.secret_confirmed_at) return reject(res);
    return next();
  }

  // Decide, no registro, se o pedido e aceito e se um segredo novo deve ser emitido.
  async function registrationCredential(req, device) {
    if (!device) return { allowed: true, issue: true };
    const secret = device.secret_hash ? secretFromRequest(req) : null;
    if (secretMatches(device, secret)) { await markConfirmed(device); return { allowed: true, issue: false }; }
    if (secret !== null || device.secret_confirmed_at) return { allowed: false };
    if (strict && device.status === 'AUTHORIZED') return { allowed: false };
    return { allowed: true, issue: true };
  }

  async function issueSecret(deviceId) {
    const secret = newSecret();
    await run(db, 'UPDATE devices SET secret_hash = ?, secret_confirmed_at = NULL WHERE id = ?', [hashSecret(secret), deviceId]);
    return secret;
  }

  return { requireDevice, registrationCredential, issueSecret,
    hasDeviceCredential: (req, device) => Boolean(device && secretMatches(device, secretFromRequest(req))) };
}

module.exports = { createDeviceAuth };
