// Regras de domínio próprio e subdomínio da plataforma.

function normalizeDomainHostname(value) {
  let raw = String(value ?? '').trim().toLowerCase();
  if (!raw) return '';
  try {
    if (!raw.includes('://')) raw = `https://${raw}`;
    const parsed = new URL(raw);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.pathname !== '/' || parsed.search || parsed.hash || parsed.port) return '';
    const hostname = parsed.hostname.replace(/\.$/, '');
    const labels = hostname.split('.');
    if (labels.length < 2 || hostname.length > 253 || labels.some(label => !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label) || label.length > 63)) return '';
    return hostname;
  } catch (_) { return ''; }
}
function normalizeOrganizationDomainType(value) {
  const type = String(value ?? 'SUBDOMAIN').trim().toUpperCase();
  return type === 'ROOT' || type === 'SUBDOMAIN' ? type : '';
}
function platformDomainSuffix() {
  return normalizeDomainHostname(process.env.TECPLAY_PLATFORM_DOMAIN || process.env.TEC_PLAY_PLATFORM_DOMAIN || '') || 'grupotec.dev.br';
}
const RESERVED_PLATFORM_SUBDOMAINS = new Set(['admin', 'api', 'app', 'auth', 'mail', 'ns', 'tecplayer', 'www']);
const MULTI_LABEL_PUBLIC_SUFFIXES = new Set([
  'ac.uk', 'co.uk', 'gov.uk', 'ltd.uk', 'me.uk', 'net.uk', 'nhs.uk', 'org.uk', 'plc.uk', 'police.uk', 'sch.uk',
  'com.au', 'edu.au', 'gov.au', 'net.au', 'org.au', 'asn.au', 'id.au',
  'com.br', 'edu.br', 'gov.br', 'mil.br', 'net.br', 'org.br', 'art.br', 'blog.br', 'eco.br', 'emp.br', 'esp.br', 'etc.br', 'far.br', 'imb.br', 'ind.br', 'inf.br', 'jor.br', 'lel.br', 'mus.br', 'odo.br', 'ppg.br', 'pro.br', 'psc.br', 'psi.br', 'qsl.br', 'rec.br', 'slg.br', 'tmp.br', 'tur.br', 'tv.br', 'vet.br', 'zlg.br',
  'co.jp', 'ne.jp', 'or.jp', 'ac.jp', 'go.jp', 'co.nz', 'net.nz', 'org.nz', 'govt.nz', 'ac.nz',
  'com.mx', 'org.mx', 'gob.mx', 'edu.mx', 'com.ar', 'com.cn', 'net.cn', 'org.cn', 'com.sg', 'com.tr', 'com.tw', 'co.in', 'firm.in', 'net.in', 'org.in', 'gen.in', 'ind.in'
]);
function isApexOrganizationDomain(hostname) {
  const labels = normalizeDomainHostname(hostname).split('.');
  if (labels.length < 2) return false;
  const lastTwo = labels.slice(-2).join('.');
  return labels.length === (MULTI_LABEL_PUBLIC_SUFFIXES.has(lastTwo) ? 3 : 2);
}
function isPlatformManagedSubdomain(hostname) {
  const normalized = normalizeDomainHostname(hostname);
  const suffix = platformDomainSuffix();
  return Boolean(normalized && normalized.endsWith(`.${suffix}`) && normalized.split('.').length === suffix.split('.').length + 1);
}
function isReservedPlatformSubdomain(hostname) {
  return isPlatformManagedSubdomain(hostname) && RESERVED_PLATFORM_SUBDOMAINS.has(normalizeDomainHostname(hostname).split('.')[0]);
}
function domainHostnameMatchesType(hostname, domainType) {
  const labels = String(hostname || '').split('.').filter(Boolean);
  const normalized = normalizeDomainHostname(hostname);
  const platformSuffix = platformDomainSuffix();
  const usesPlatformDomain = normalized === platformSuffix || normalized.endsWith(`.${platformSuffix}`);
  if (usesPlatformDomain) return domainType === 'SUBDOMAIN' && isPlatformManagedSubdomain(normalized) && !isReservedPlatformSubdomain(normalized);
  if (domainType === 'ROOT') return labels.length >= 2;
  return labels.length >= 3;
}
function normalizeDnsHostname(value) { return String(value ?? '').trim().toLowerCase().replace(/\.$/, ''); }
function platformCnameTarget() {
  const configured = normalizeDomainHostname(process.env.TECPLAY_CNAME_TARGET || process.env.TEC_PLAY_CNAME_TARGET || process.env.PUBLIC_HOSTNAME || '');
  return configured || 'tecplayer.grupotec.dev.br';
}

module.exports = { normalizeDomainHostname, normalizeOrganizationDomainType, platformDomainSuffix, RESERVED_PLATFORM_SUBDOMAINS, MULTI_LABEL_PUBLIC_SUFFIXES, isApexOrganizationDomain, isPlatformManagedSubdomain, isReservedPlatformSubdomain, domainHostnameMatchesType, normalizeDnsHostname, platformCnameTarget };
