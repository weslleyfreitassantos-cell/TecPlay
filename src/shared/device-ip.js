'use strict';
const { isIP } = require('node:net');

// The player reports its active interface address. Proxy/socket addresses are
// stored separately and must never be presented as the device's LAN address.
function deviceLocalIp(value) {
  if (typeof value !== 'string') return null;
  const ip = value.trim();
  const family = isIP(ip);
  if (!family || ip.includes('%')) return null;
  if (family === 4 && /^(?:0\.|127\.|169\.254\.|(?:22[4-9]|23\d|24\d|25[0-5])\.)/.test(ip)) return null;
  if (family === 6 && /^(?:::|::1|fe[89ab]|ff)/i.test(ip)) return null;
  return ip;
}
module.exports = { deviceLocalIp };
