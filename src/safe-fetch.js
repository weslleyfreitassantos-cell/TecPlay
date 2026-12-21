'use strict';

// Busca de URLs informadas por usuarios (RSS e imagens) sem acesso a rede interna (SSRF).
// A validacao acontece dentro do lookup usado pela propria conexao, o que evita DNS rebinding,
// e e repetida em cada redirecionamento.
const dns = require('node:dns');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const zlib = require('node:zlib');

const blockedV4 = new net.BlockList();
for (const [network, prefix] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]]) {
  blockedV4.addSubnet(network, prefix, 'ipv4');
}
const globalV6 = new net.BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
const blockedV6 = new net.BlockList();
for (const [network, prefix] of [['2001::', 32], ['2001:db8::', 32], ['2002::', 16]]) blockedV6.addSubnet(network, prefix, 'ipv6');
const mappedV4 = new net.BlockList();
mappedV4.addSubnet('::ffff:0:0', 96, 'ipv6');

function isPublicAddress(address) {
  const family = net.isIP(address);
  if (family === 4) return !blockedV4.check(address, 'ipv4');
  if (family !== 6) return false;
  if (mappedV4.check(address, 'ipv6')) {
    // BlockList compara enderecos IPv4 mapeados com as regras IPv4.
    return !blockedV4.check(address, 'ipv6');
  }
  return globalV6.check(address, 'ipv6') && !blockedV6.check(address, 'ipv6');
}

const fetchError = (code, message) => Object.assign(new Error(message), { code });

function createSafeFetch({ lookup = dns.lookup, isAllowedAddress = isPublicAddress, maxBytes = 8 * 1024 * 1024, maxRedirects = 4 } = {}) {
  const guardedLookup = (hostname, options, callback) => {
    lookup(hostname, { ...options, all: true }, (error, addresses) => {
      if (error) return callback(error);
      if (!addresses.length || addresses.some((item) => !isAllowedAddress(item.address))) {
        return callback(fetchError('BLOCKED_ADDRESS', 'Endereço de destino não permitido.'));
      }
      return options.all ? callback(null, addresses) : callback(null, addresses[0].address, addresses[0].family);
    });
  };

  function requestOnce(url, { headers = {}, signal } = {}) {
    return new Promise((resolve, reject) => {
      if (!['http:', 'https:'].includes(url.protocol)) return reject(fetchError('BLOCKED_ADDRESS', 'Protocolo não permitido.'));
      const literal = url.hostname.replace(/^\[|\]$/g, '');
      // O lookup nao e chamado para IPs literais.
      if (net.isIP(literal) && !isAllowedAddress(literal)) return reject(fetchError('BLOCKED_ADDRESS', 'Endereço de destino não permitido.'));
      const request = (url.protocol === 'https:' ? https : http).request(url, {
        method: 'GET', signal, lookup: guardedLookup, agent: false,
        headers: { ...headers, 'Accept-Encoding': 'gzip, deflate, br' }
      }, (response) => {
        if ([301, 302, 303, 307, 308].includes(response.statusCode) && response.headers.location) {
          response.destroy();
          return resolve({ redirect: response.headers.location, status: response.statusCode });
        }
        const chunks = [];
        let size = 0;
        response.on('data', (chunk) => {
          size += chunk.length;
          if (size > maxBytes) { response.destroy(); return reject(fetchError('RESPONSE_TOO_LARGE', 'Resposta grande demais.')); }
          return chunks.push(chunk);
        });
        response.on('error', reject);
        response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) }));
        return undefined;
      });
      request.on('error', reject);
      return request.end();
    });
  }

  function decode(body, encoding) {
    const decoder = { gzip: zlib.gunzipSync, deflate: zlib.inflateSync, br: zlib.brotliDecompressSync }[String(encoding || '').toLowerCase()];
    if (!decoder) return body;
    try { return decoder(body, { maxOutputLength: maxBytes }); }
    catch (error) {
      if (error.code === 'ERR_BUFFER_TOO_LARGE') throw fetchError('RESPONSE_TOO_LARGE', 'Resposta grande demais.');
      throw error;
    }
  }

  return async function safeFetch(input, options = {}) {
    let url = new URL(input);
    for (let hop = 0; hop <= maxRedirects; hop += 1) {
      const result = await requestOnce(url, options);
      if (result.redirect) {
        if (options.redirect === 'manual') return new Response(null, { status: result.status, headers: { Location: result.redirect } });
        url = new URL(result.redirect, url);
        continue;
      }
      const headers = new Headers();
      for (const [name, value] of Object.entries(result.headers)) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
      const body = [204, 205, 304].includes(result.status) ? null : decode(result.body, result.headers['content-encoding']);
      return new Response(body, { status: result.status, headers });
    }
    throw fetchError('TOO_MANY_REDIRECTS', 'Redirecionamentos demais.');
  };
}

module.exports = { createSafeFetch, isPublicAddress };
