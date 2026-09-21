import dns from 'node:dns/promises'
import net from 'node:net'

function isPrivateIpv4(address: string): boolean {
  const parts = address.split('.').map(Number)
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true
  const [a = 0, b = 0, c = 0] = parts
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 192 && b === 0 && c === 2) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  )
}

function isPrivateIpv6(address: string): boolean {
  const normalized = address.toLowerCase()
  if (normalized === '::' || normalized === '::1') return true
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true
  if (/^fe[89ab]/.test(normalized)) return true

  // IPv4-mapped IPv6 can be rendered either with a dotted-quad suffix or
  // entirely in hexadecimal. Normalize the common dotted form explicitly;
  // hexadecimal mapped literals are rejected conservatively below when they
  // fall inside ::ffff:0:0/96.
  const mapped = normalized.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
  if (mapped) return isPrivateIpv4(mapped[1]!)
  if (normalized.startsWith('::ffff:')) return true

  // Documentation range: never a legitimate public upstream target.
  if (normalized.startsWith('2001:db8:') || normalized === '2001:db8::') return true
  return false
}

function normalizeHostname(hostname: string): string {
  const normalized = hostname.toLowerCase()
  if (normalized.startsWith('[') && normalized.endsWith(']')) return normalized.slice(1, -1)
  return normalized
}

function isPrivateAddress(address: string): boolean {
  const version = net.isIP(address)
  if (version === 4) return isPrivateIpv4(address)
  if (version === 6) return isPrivateIpv6(address)
  return true
}

export async function assertPublicHttps(rawUrl: string): Promise<URL> {
  const url = new URL(rawUrl)
  if (url.protocol !== 'https:') throw new Error('Only HTTPS upstreams are accepted')

  const hostname = normalizeHostname(url.hostname)
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.local')) {
    throw new Error('Private upstream host is not allowed')
  }

  if (net.isIP(hostname)) {
    if (isPrivateAddress(hostname)) throw new Error('Private upstream address is not allowed')
    return url
  }

  // Resolve on every validation. Caching a previous "public" verdict is unsafe
  // for an egress proxy: a hostname controlled by an attacker can change from a
  // public address to an internal one (DNS rebinding) while a cached verdict is
  // still considered trusted.
  const results = await dns.lookup(hostname, { all: true, verbatim: true })
  if (results.length === 0 || results.some((result) => isPrivateAddress(result.address))) {
    throw new Error('Upstream host resolves to a private address')
  }

  return url
}
