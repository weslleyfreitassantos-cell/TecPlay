export function isHlsManifest(body: string): boolean {
  return body.trimStart().startsWith('#EXTM3U')
}

export function isLiveManifest(body: string): boolean {
  if (!isHlsManifest(body) || body.includes('#EXT-X-ENDLIST')) return false
  if (body.includes('#EXT-X-STREAM-INF')) return false
  return body.includes('#EXT-X-TARGETDURATION') || body.includes('#EXTINF:')
}

export function rewriteHlsManifest(
  body: string,
  baseUrl: string,
  mapUri: (absoluteUrl: string) => string,
): string {
  const rewrite = (raw: string): string => {
    const absolute = new URL(raw, baseUrl).toString()
    return mapUri(absolute)
  }

  return body
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim()
      if (!trimmed) return line
      if (!trimmed.startsWith('#')) return rewrite(trimmed)
      if (!trimmed.includes('URI="')) return line
      return line.replace(/URI="([^"]+)"/g, (_match, uri: string) => `URI="${rewrite(uri)}"`)
    })
    .join('\n')
}
