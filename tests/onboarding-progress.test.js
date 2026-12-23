const test = require('node:test');
const assert = require('node:assert/strict');
const createOperations = require('../src/features/operacao-produtividade');

test('onboarding remembers a previously connected screen and completion per company', async () => {
  const progress = new Map();
  const counts = { a: 1, b: 0 };
  const seen = { a: '2026-01-01T00:00:00.000Z', b: null };
  const ctx = {
    db: {},
    nowIso: () => '2026-01-02T00:00:00.000Z',
    resolveOrganizationBranding: async id => ({ organization: { id }, branding: { updated_by_user_id: counts[id] ? 'user' : null } }),
    get: async (_, sql, [id]) => {
      if (sql.includes('organization_onboarding_progress')) return progress.get(id) || null;
      if (sql.includes('MIN(d.last_seen_at)')) return { connected_at: seen[id] };
      return { cnt: counts[id] };
    },
    run: async (_, sql, args) => {
      const [id, connected, completed] = args;
      const row = progress.get(id) || {};
      row.first_connected_at ||= connected;
      if (sql.includes('completed_at')) row.completed_at ||= completed;
      progress.set(id, row);
    }
  };
  const { companyOnboardingReadiness } = createOperations(ctx);
  const first = await companyOnboardingReadiness('a');
  assert.equal(first.completed, 8);
  assert.equal(first.onboarding_complete, true);
  seen.a = null;
  counts.a = 0;
  const later = await companyOnboardingReadiness('a');
  assert.equal(later.onboarding_complete, true);
  assert.equal(later.steps.find(s => s.key === 'connected').done, true);
  const other = await companyOnboardingReadiness('b');
  assert.equal(other.onboarding_complete, false);
  assert.equal(other.steps.find(s => s.key === 'connected').done, false);
});
