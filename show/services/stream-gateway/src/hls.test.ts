import assert from 'node:assert/strict'
import test from 'node:test'
import { isHlsManifest, isLiveManifest, rewriteHlsManifest } from './hls.js'

test('recognizes HLS and live manifests', () => {
  assert.equal(isHlsManifest('#EXTM3U\n#EXT-X-VERSION:3'), true)
  assert.equal(isHlsManifest('not hls'), false)
  assert.equal(isLiveManifest('#EXTM3U\n#EXT-X-TARGETDURATION:6'), true)
  assert.equal(isLiveManifest('#EXTM3U\n#EXT-X-ENDLIST'), false)
})

test('rewrites relative variants and segments through the proxy mapper', () => {
  const input = [
    '#EXTM3U',
    '#EXT-X-STREAM-INF:BANDWIDTH=1200000',
    '720/index.m3u8',
    '#EXTINF:6.0,',
    'segment-1.ts',
  ].join('\n')

  const seen: string[] = []
  const output = rewriteHlsManifest(input, 'https://origin.example/live/master.m3u8', (url) => {
    seen.push(url)
    return `/proxy/${Buffer.from(url).toString('base64url')}`
  })

  assert.deepEqual(seen, [
    'https://origin.example/live/720/index.m3u8',
    'https://origin.example/live/segment-1.ts',
  ])
  assert.match(output, /\/proxy\//)
  assert.equal(output.includes('720/index.m3u8'), false)
  assert.equal(output.includes('segment-1.ts'), false)
})

test('rewrites URI attributes used by keys, maps and media tags', () => {
  const input = [
    '#EXTM3U',
    '#EXT-X-KEY:METHOD=AES-128,URI="keys/key.bin"',
    '#EXT-X-MAP:URI="init.mp4"',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",URI="audio/prog.m3u8"',
  ].join('\n')

  const output = rewriteHlsManifest(input, 'https://origin.example/live/index.m3u8', (url) => `proxy:${url}`)

  assert.match(output, /URI="proxy:https:\/\/origin\.example\/live\/keys\/key\.bin"/)
  assert.match(output, /URI="proxy:https:\/\/origin\.example\/live\/init\.mp4"/)
  assert.match(output, /URI="proxy:https:\/\/origin\.example\/live\/audio\/prog\.m3u8"/)
})

test('preserves comments and blank lines', () => {
  const input = '#EXTM3U\n# custom comment\n\nsegment.ts\n'
  const output = rewriteHlsManifest(input, 'https://origin.example/live/index.m3u8', (url) => `proxy:${url}`)

  assert.equal(output.startsWith('#EXTM3U\n# custom comment\n\n'), true)
  assert.match(output, /proxy:https:\/\/origin\.example\/live\/segment\.ts/)
})
