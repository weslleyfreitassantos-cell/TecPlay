import assert from 'node:assert/strict'
import test from 'node:test'
import { assertPublicHttps } from './security.js'

test('rejects non-HTTPS upstreams', async () => {
  await assert.rejects(() => assertPublicHttps('http://8.8.8.8/live.m3u8'), /Only HTTPS/)
})

test('rejects private IPv4 literals', async () => {
  const urls = [
    'https://127.0.0.1/live.m3u8',
    'https://10.0.0.1/live.m3u8',
    'https://169.254.169.254/latest/meta-data',
    'https://172.16.0.1/live.m3u8',
    'https://192.168.1.1/live.m3u8',
    'https://100.64.0.1/live.m3u8',
  ]

  for (const url of urls) {
    await assert.rejects(() => assertPublicHttps(url), /Private upstream address/)
  }
})

test('rejects bracketed private IPv6 literals', async () => {
  await assert.rejects(() => assertPublicHttps('https://[::1]/live.m3u8'), /Private upstream address/)
  await assert.rejects(() => assertPublicHttps('https://[fc00::1]/live.m3u8'), /Private upstream address/)
  await assert.rejects(() => assertPublicHttps('https://[fe80::1]/live.m3u8'), /Private upstream address/)
})

test('accepts a public HTTPS IP literal without DNS lookup', async () => {
  const result = await assertPublicHttps('https://8.8.8.8/live.m3u8')
  assert.equal(result.protocol, 'https:')
  assert.equal(result.hostname, '8.8.8.8')
})
