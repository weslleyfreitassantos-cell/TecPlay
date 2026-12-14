// Domínios próprios e subdomínios: DNS, HTTPS e verificação.
// Funções que antes ficavam dentro de createApp. ctx dá acesso às demais variáveis e funções de createApp.
module.exports = function create(ctx) {
  function publicOrganizationDomain(row) {
    const storedType = ctx.normalizeOrganizationDomainType(row?.domain_type) || 'SUBDOMAIN';
    const domainType = ctx.isPlatformManagedSubdomain(row?.hostname) ? 'SUBDOMAIN' : storedType;
    return {
      hostname: row?.hostname || '',
      domain_type: domainType,
      target_host: row?.target_host || ctx.platformCnameTarget(),
      status: row?.status || 'PENDING',
      last_error: row?.last_error || null,
      verified_at: row?.verified_at || null,
      last_checked_at: row?.last_checked_at || null,
      is_active: row?.status === 'VERIFIED',
      access_url: row?.status === 'VERIFIED' && row?.hostname ? `https://${row.hostname}` : null
    };
  }

  async function resolveDomainAddresses(hostname) {
    const answers = await Promise.allSettled([ctx.resolveIpv4(hostname), ctx.resolveIpv6(hostname)]);
    const records = answers.flatMap((answer) => answer.status === 'fulfilled' ? answer.value || [] : []);
    const missingCodes = /ENOTFOUND|ENODATA|NODATA|ENONAME/i;
    const retryableFailure = answers.find((answer) => answer.status === 'rejected' && !missingCodes.test(answer.reason?.code || ''));
    if (!records.length && retryableFailure) throw retryableFailure.reason;
    return records.map((address) => String(address).trim()).filter(Boolean);
  }

  async function checkOrganizationDomainDns(domain) {
    const domainType = ctx.normalizeOrganizationDomainType(domain?.domain_type) || 'SUBDOMAIN';
    if (ctx.isPlatformManagedSubdomain(domain?.hostname)) {
      try {
        const addresses = await resolveDomainAddresses(domain.hostname);
        return addresses.length
          ? { status: 'VERIFIED', lastError: null }
          : { status: 'ERROR', lastError: 'O subdomínio da plataforma ainda não está resolvendo no DNS.' };
      } catch (_) {
        return { status: 'ERROR', lastError: 'Não foi possível confirmar o DNS do subdomínio da plataforma agora.' };
      }
    }
    if (ctx.isApexOrganizationDomain(domain.hostname)) {
      let domainAddresses = [];
      let targetAddresses = [];
      try {
        [domainAddresses, targetAddresses] = await Promise.all([
          resolveDomainAddresses(domain.hostname),
          resolveDomainAddresses(domain.target_host)
        ]);
      } catch (_) {
        return { status: 'ERROR', lastError: 'Não foi possível consultar os registros de endereço do domínio agora.' };
      }
      if (!targetAddresses.length) return { status: 'ERROR', lastError: 'Não foi possível consultar os endereços do destino do TecPlay.' };
      if (!domainAddresses.length) return { status: 'ERROR', lastError: 'Nenhum registro A ou AAAA foi encontrado para o domínio raiz.' };
      if (domainAddresses.some((address) => targetAddresses.includes(address))) return { status: 'VERIFIED', lastError: null };
      return {
        status: 'ERROR',
        lastError: 'O domínio raiz resolve para ' + domainAddresses.join(', ') + ', mas o destino do TecPlay resolve para ' + targetAddresses.join(', ') + '.'
      };
    }
    let lastError = 'O apontamento CNAME ainda não foi encontrado.';
    try {
      const answers = await ctx.resolveCname(domain.hostname);
      const normalizedAnswers = (answers || []).map(ctx.normalizeDnsHostname);
      if (normalizedAnswers.includes(ctx.normalizeDnsHostname(domain.target_host))) return { status: 'VERIFIED', lastError: null };
      if (normalizedAnswers.length) lastError = 'O CNAME aponta para ' + normalizedAnswers.join(', ') + ', mas deve apontar para ' + domain.target_host + '.';
    } catch (error) {
      lastError = /ENOTFOUND|ENODATA|SERVFAIL|ETIMEOUT/i.test(error.code || '')
        ? 'Nenhum CNAME foi encontrado para este subdomínio.'
        : 'Não foi possível consultar o DNS agora.';
    }
    return { status: 'ERROR', lastError };
  }

  async function checkOrganizationDomainHttps(domain) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await ctx.domainHttpsFetch(`https://${domain.hostname}/health`, {
        method: 'GET',
        redirect: 'manual',
        cache: 'no-store',
        signal: controller.signal
      });
      if (!response.ok) return { status: 'PENDING', lastError: `DNS correto; HTTPS ainda não respondeu corretamente (HTTP ${response.status}).` };
      const health = await response.json().catch(() => null);
      if (health?.app === 'Tech Play' && health?.status === 'ok') return { status: 'VERIFIED', lastError: null };
      return { status: 'PENDING', lastError: 'HTTPS respondeu, mas o endereço ainda não está encaminhado ao TecPlay.' };
    } catch (_) {
      return { status: 'PENDING', lastError: 'DNS correto; aguardando a emissão e ativação do certificado HTTPS.' };
    } finally {
      clearTimeout(timeout);
    }
  }

  async function verifyOrganizationDomain(domain) {
    const dnsCheck = await checkOrganizationDomainDns(domain);
    if (dnsCheck.status !== 'VERIFIED' || ctx.isPlatformManagedSubdomain(domain.hostname)) return dnsCheck;
    return checkOrganizationDomainHttps(domain);
  }

  async function organizationDomainForProxy(hostname) {
    const normalized = ctx.normalizeDomainHostname(hostname);
    if (!normalized) return null;
    const domain = await ctx.get(ctx.db, `SELECT od.*,o.status AS organization_status FROM organization_domains od
      JOIN organizations o ON o.id=od.organization_id WHERE od.hostname=?`, [normalized]);
    if (!domain || domain.organization_status !== 'ACTIVE') return null;
    const dnsCheck = await checkOrganizationDomainDns(domain);
    return dnsCheck.status === 'VERIFIED' ? domain : null;
  }

  async function refreshPlatformManagedOrganizationDomain(domain, organizationId) {
    if (!domain || !ctx.isPlatformManagedSubdomain(domain.hostname) || ctx.isReservedPlatformSubdomain(domain.hostname)) return domain;
    if (domain.domain_type === 'SUBDOMAIN' && domain.status === 'VERIFIED') return domain;
    const checkedAt = ctx.nowIso();
    await ctx.run(ctx.db, `UPDATE organization_domains SET domain_type='SUBDOMAIN',status='VERIFIED',last_error=NULL,verified_at=COALESCE(verified_at,?),last_checked_at=?,updated_at=? WHERE organization_id=?`, [
      checkedAt,
      checkedAt,
      checkedAt,
      organizationId
    ]);
    return ctx.get(ctx.db, 'SELECT * FROM organization_domains WHERE organization_id=?', [organizationId]);
  }

  async function platformSubdomainAvailability(req, res, organizationId) {
    const prefix = String(req.query?.prefix || '').trim().toLowerCase();
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(prefix)) {
      return ctx.fail(res, 400, 'INVALID_SUBDOMAIN', 'Use um nome de subdomínio válido, sem pontos ou espaços.');
    }
    const hostname = `${prefix}.${ctx.platformDomainSuffix()}`;
    const existing = await ctx.get(ctx.db, 'SELECT organization_id FROM organization_domains WHERE hostname=? AND organization_id<>?', [hostname, organizationId]);
    const reserved = ctx.RESERVED_PLATFORM_SUBDOMAINS.has(prefix);
    const available = !reserved && !existing;
    return ctx.ok(res, {
      available,
      hostname,
      platform_domain: ctx.platformDomainSuffix(),
      message: reserved ? 'Este nome é reservado pela plataforma.' : existing ? 'Este subdomínio já está vinculado a outra empresa.' : 'Este subdomínio está disponível para esta empresa.'
    });
  }

  async function getAdminDomainOrganization(req, res) {
    if (req.session.user?.role !== 'SUPER_ADMIN') {
      ctx.fail(res, 403, 'FORBIDDEN', 'Somente Super Admin pode configurar o domínio de uma empresa.');
      return null;
    }
    const requestedId = ctx.clean(req.params.orgId, 100);
    const organizationId = requestedId.startsWith('customer-') ? requestedId : `customer-${requestedId}`;
    const organization = await ctx.get(ctx.db, `SELECT * FROM organizations
      WHERE id=? AND type='CUSTOMER' AND parent_organization_id IS NULL`, [organizationId]);
    if (!organization) {
      ctx.fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa principal não encontrada.');
      return null;
    }
    return organization;
  }

  return { publicOrganizationDomain, resolveDomainAddresses, checkOrganizationDomainDns, checkOrganizationDomainHttps, verifyOrganizationDomain, organizationDomainForProxy, refreshPlatformManagedOrganizationDomain, platformSubdomainAvailability, getAdminDomainOrganization };
};
