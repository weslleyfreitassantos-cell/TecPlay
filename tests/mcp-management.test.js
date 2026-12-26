'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const crypto = require('node:crypto');
const { createApp } = require('../src/server');

test('MCP Lote 1 e Lote 2: macro e microgerenciamento + rodapé via MCP', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = 'http://127.0.0.1:' + server.address().port;

  let cookie = '';
  async function post(path, body, token) {
    const res = await fetch(base + path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : cookie ? { Cookie: cookie } : {})
      },
      body: JSON.stringify(body)
    });
    if (res.headers.get('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
    return { status: res.status, body: await res.json() };
  }

  const mcp = (token, method, params = {}) => post('/api/mcp', { jsonrpc: '2.0', id: 1, method, params }, token);
  const callTool = async (token, name, args = {}) => {
    const res = await mcp(token, 'tools/call', { name, arguments: args });
    assert.equal(res.status, 200);
    assert.ok(!res.body.error, `Tool ${name} error: ${JSON.stringify(res.body.error)}`);
    assert.ok(!res.body.result?.isError, `Tool ${name} isError: ${JSON.stringify(res.body.result)}`);
    return JSON.parse(res.body.result.content[0].text);
  };

  try {
    // Login Super Admin e gerar token MCP da conta (sem empresa selecionada)
    assert.equal((await post('/api/auth/login', { email: 'admin@techplay.local', password: 'TechPlay123!' })).status, 200);
    const issued = await post('/api/remote/mcp/tokens', {
      label: 'MCP Macro/Micro Test',
      scopes: ['campaigns:write', 'campaigns:publish', 'insights:read', 'organizations:manage', 'devices:command']
    });
    assert.ok([200, 201].includes(issued.status));
    const token = issued.body.token;

    // 1. tools/list inclui todas as novas ferramentas de Lote 1 e Lote 2
    const listed = await mcp(token, 'tools/list');
    const names = listed.body.result.tools.map((t) => t.name);
    for (const expected of ['get_whoami', 'get_network_overview', 'list_operational_alerts', 'get_screen_detail', 'get_licenses_summary', 'list_footers', 'list_templates', 'get_media_usage', 'get_commercial_overview', 'list_audit_events', 'create_footer', 'apply_footer_to_campaign', 'unassign_screen_playlist', 'list_content_templates', 'create_content_template', 'list_shared_contents', 'share_platform_content', 'validate_shared_content_usage']) {
      assert.ok(names.includes(expected), `Faltou ferramenta MCP: ${expected}`);
    }

    // 2. get_whoami sem organization_id (inclui name e email do principal)
    const who = await callTool(token, 'get_whoami');
    assert.equal(who.user.role, 'SUPER_ADMIN');
    assert.equal(who.user.email, 'admin@techplay.local');
    assert.ok(who.user.name);
    assert.ok(who.organizations.length >= 1);
    const orgId = who.organizations[0].id;

    // 3. get_network_overview (macro na rede inteira sem organization_id)
    const macro = await callTool(token, 'get_network_overview');
    assert.equal(macro.scope, 'account_network');
    assert.ok(macro.organizations_count >= 1);
    assert.equal(typeof macro.screens.total, 'number');

    // 4. Alertas, licenças, mídia, comercial, templates e auditoria na empresa
    const alerts = await callTool(token, 'list_operational_alerts', { organization_id: orgId });
    assert.equal(alerts.organization_id, orgId);
    assert.ok(Array.isArray(alerts.alerts));

    const lics = await callTool(token, 'get_licenses_summary', { organization_id: orgId });
    assert.equal(typeof lics.counts.total, 'number');

    const usage = await callTool(token, 'get_media_usage', { organization_id: orgId });
    assert.equal(typeof usage.total_media, 'number');

    const comm = await callTool(token, 'get_commercial_overview', { organization_id: orgId });
    assert.equal(comm.organization_id, orgId);

    const tpls = await callTool(token, 'list_templates', { organization_id: orgId });
    assert.ok(Array.isArray(tpls.templates));

    const audit = await callTool(token, 'list_audit_events', { organization_id: orgId, limit: 5 });
    assert.ok(Array.isArray(audit.events));

    // 5. Lote 2: list_footers -> create_footer (EUA) -> create_campaign -> apply_footer_to_campaign
    const footersBefore = await callTool(token, 'list_footers', { organization_id: orgId });
    assert.equal(footersBefore.builtin_presets.length, 6);

    const createdFooter = await callTool(token, 'create_footer', {
      organization_id: orgId,
      name: 'Rodapé Filial NY via MCP',
      preset_key: 'wellness-banner',
      timezone: 'America/New_York'
    });
    assert.ok(createdFooter.footer_id);
    assert.equal(createdFooter.config.timezone, 'America/New_York');

    const camp = await callTool(token, 'create_campaign', {
      organization_id: orgId,
      name: 'Campanha MCP com Rodapé',
      items: []
    });
    const campaignId = camp.campaign?.id || camp.id;
    assert.ok(campaignId);

    // Exige confirm: true nas ferramentas mutantes/live
    const unconfirmedFooter = await mcp(token, 'tools/call', { name: 'apply_footer_to_campaign', arguments: { organization_id: orgId, campaign_id: campaignId, footer_id: createdFooter.footer_id } });
    assert.equal(unconfirmedFooter.body.result?.isError, true);
    assert.equal(unconfirmedFooter.body.result?.content?.[0]?.text, 'CONFIRMATION_REQUIRED');

    const applied = await callTool(token, 'apply_footer_to_campaign', {
      organization_id: orgId,
      campaign_id: campaignId,
      footer_id: createdFooter.footer_id,
      timezone: 'America/Los_Angeles',
      height_percent: 24,
      confirm: true
    });
    assert.equal(applied.campaign_id, campaignId);
    assert.equal(applied.footer_height_percent, 24);
    assert.equal(applied.footer.timezone, 'America/Los_Angeles');

    // 6. Lote 3: catálogo de templates editoriais + criação via MCP + compartilhamento Super Admin + validação
    const catalogRes = await callTool(token, 'list_content_templates', { dynamic_only: true });
    assert.ok(catalogRes.total >= 10, 'Deve listar templates dinâmicos de API');

    const unconfirmedTpl = await mcp(token, 'tools/call', { name: 'create_content_template', arguments: { organization_id: orgId, template_key: 'editorial-cultural-agenda' } });
    assert.equal(unconfirmedTpl.body.result?.isError, true);
    assert.equal(unconfirmedTpl.body.result?.content?.[0]?.text, 'CONFIRMATION_REQUIRED');

    const createdTpl = await callTool(token, 'create_content_template', {
      organization_id: orgId,
      template_key: 'editorial-cultural-agenda',
      name: 'Agenda Cultural MCP',
      orientation: '16:9',
      duration_seconds: 15,
      fields: { section: 'AGENDA', weekday: 'SÁBADO', dateBadge: '10 DE JAN', eventTitle: 'FESTIVAL DE VERÃO' },
      campaign_id: campaignId,
      confirm: true
    });
    assert.ok(createdTpl.template_id, 'Deve retornar template_id criado');
    assert.equal(createdTpl.attached_campaign_id, campaignId);

    const unconfirmedShare = await mcp(token, 'tools/call', { name: 'share_platform_content', arguments: { source_organization_id: orgId, content_kind: 'PLAYLIST', source_id: campaignId } });
    assert.equal(unconfirmedShare.body.result?.isError, true);
    assert.equal(unconfirmedShare.body.result?.content?.[0]?.text, 'CONFIRMATION_REQUIRED');

    const sharedRes = await callTool(token, 'share_platform_content', {
      source_organization_id: orgId,
      content_kind: 'PLAYLIST',
      source_id: campaignId,
      target_scope: 'ALL',
      require_validation: true,
      title: 'Playlist Oficial Compartilhada via MCP',
      confirm: true
    });
    assert.ok(sharedRes.shared_id);
    assert.equal(sharedRes.require_validation, true);
    assert.equal(sharedRes.read_only, true);

    const listedShared = await callTool(token, 'list_shared_contents', { include_pending_usages: true });
    assert.ok(listedShared.items.some((s) => s.id === sharedRes.shared_id));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    runtime.close();
  }
});
