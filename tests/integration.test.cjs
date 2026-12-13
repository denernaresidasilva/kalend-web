/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const pathModule = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
function load(file, mocks = {}, globals = {}) {
  const source = fs.readFileSync(file, 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  const loaded = { exports: {} };
  vm.runInNewContext(compiled, { module: loaded, exports: loaded.exports, require: id => id === "./auth-provider" && !(id in mocks) ? { useAuth: () => ({ profile: { user: { id: "fixture-user" } } }) } : id in mocks ? mocks[id] : id === "./api" && mocks["@/lib/api"] ? mocks["@/lib/api"] : id.startsWith('@/') || id.startsWith('./') ? loadModule(id.startsWith('@/') ? id.slice(2) : pathModule.join(pathModule.dirname(file), id), mocks, globals) : require(id), process: { env: { NEXT_PUBLIC_API_URL: 'https://api-dev.kalend.tech' } }, console, setTimeout, clearTimeout, URL, Error, ...globals }, { filename: file });
  return loaded.exports;
}
function loadModule(base, mocks, globals) { const file = ['.ts', '.tsx'].map(ext => base + ext).find(file => fs.existsSync(file)); return load(file, mocks, globals); }
const response = (status, value = {}) => new Response(status === 204 ? null : JSON.stringify(value), { status });
function client(handler, extras = {}) {
  const calls = []; const events = [];
  const api = load('lib/api.ts', {}, {
    fetch: async (url, init) => { calls.push({ path: new URL(url).pathname, ...init }); return handler(new URL(url).pathname, init); },
    navigator: { locks: { request: async (_name, options, work) => (work || options)() } },
    window: { dispatchEvent: event => events.push(event.type) }, Event, CustomEvent: class extends Event { constructor(type, init) { super(type); this.detail = init.detail; } },
    ...extras,
  });
  return { api, calls, events };
}
test('login, me, logout: cookies, JSON contract and 204', async () => {
  const me = { user: { name: 'Admin' }, systemRole: 'SUPER_ADMIN', memberships: [] };
  const { api, calls } = client(path => response(path === '/auth/logout' ? 204 : 200, path === '/auth/me' ? me : { authenticated: true }));
  await api.api('/auth/login', { method: 'POST', ...api.jsonBody({ email: 'admin@example.test', password: 'example-password' }) });
  assert.deepEqual(await api.api('/auth/me'), me);
  assert.equal(await api.api('/auth/logout', { method: 'POST' }), undefined);
  assert.equal(calls.length, 3);
  assert.ok(calls.every(call => call.credentials === 'include' && call.cache === 'no-store'));
  assert.equal(calls[0].body, JSON.stringify({ email: 'admin@example.test', password: 'example-password' }));
});
test('invalid login never refreshes and never exposes internal messages', async () => {
  const { api, calls } = client(() => response(401, { message: 'INTERNAL_SECRET' }));
  await assert.rejects(api.api('/auth/login', { method: 'POST' }), error => error.status === 401 && !error.message.includes('INTERNAL_SECRET'));
  assert.equal(calls.length, 1);
});
test('concurrent 401 uses a single refresh and retries each request once', async () => {
  let refreshed = false;
  const { api, calls } = client(async path => {
    if (path === '/auth/refresh') { await new Promise(resolve => setTimeout(resolve, 5)); refreshed = true; return response(200); }
    return response(refreshed ? 200 : 401, { total: 1 });
  });
  await Promise.all([api.api('/companies'), api.api('/dashboard/summary'), api.api('/finance')]);
  assert.equal(calls.filter(call => call.path === '/auth/refresh').length, 1);
  for (const path of ['/companies', '/dashboard/summary', '/finance']) assert.equal(calls.filter(call => call.path === path).length, 2);
});
test('failed refresh ends session, with no retry loop', async () => {
  const { api, calls, events } = client(() => response(401));
  await assert.rejects(api.api('/auth/me'));
  await assert.rejects(api.api('/companies'));
  assert.equal(calls.filter(call => call.path === '/auth/refresh').length, 1);
  assert.ok(events.includes('kalend:session-ended'));
});
test('401 after successful refresh ends session without a second refresh', async () => {
  const { api, calls, events } = client(path => response(path === '/auth/refresh' ? 200 : 401));
  await assert.rejects(api.api('/companies'));
  assert.equal(calls.filter(call => call.path === '/auth/refresh').length, 1);
  assert.ok(events.includes('kalend:session-ended'));
});
test('another tab rotated: access probe prevents redundant refresh', async () => {
  let requests = 0;
  const { api, calls } = client(path => response(path === '/auth/me' || requests++ > 0 ? 200 : 401));
  await api.api('/companies');
  assert.equal(calls.filter(call => call.path === '/auth/refresh').length, 0);
});
test('403/400/409/422/429/500/503 sanitized and never refreshed', async () => {
  for (const status of [400, 403, 409, 422, 429, 500, 503]) {
    const { api, calls } = client(() => response(status, { message: 'PRIVATE DATABASE DETAILS' }));
    await assert.rejects(api.api('/companies'), error => error.status === status && !error.message.includes('PRIVATE'));
    assert.equal(calls.length, 1);
  }
});
test('no cross-tab lock support fails closed', async () => {
  const { api, calls } = client(() => response(401), { navigator: {} });
  await assert.rejects(api.api('/companies'));
  assert.equal(calls.length, 1);
});
test('all admin children remain unmounted while loading, unauthenticated, or ordinary user', () => {
  for (const state of [ { loading: true, profile: null }, { loading: false, profile: null }, { loading: false, profile: { systemRole: 'USER', user: { name: 'User' } } }, { loading: false, profile: { systemRole: 'SUPER_ADMIN', user: { name: 'Admin' } } } ]) {
    const redirects = []; const effects = [];
    const Layout = load('app/super-admin/layout.tsx', {
      react: { ...React, useEffect: fn => effects.push(fn) },
      'next/link': ({ children }) => React.createElement('a', null, children),
      'next/navigation': { useRouter: () => ({ replace: path => redirects.push(path) }) },
      '@/components/auth-provider': { useAuth: () => ({ ...state, error: '', reload() {}, logout() {} }) },
      '@/lib/contracts': { isSuperAdmin: profile => profile?.systemRole === 'SUPER_ADMIN' },
      '@/components/super-admin/admin-shell': { AdminShell: ({ children }) => children },
    }).default;
    let mounted = false;
    function Protected() { mounted = true; return React.createElement('p', null, 'PRIVATE CONTENT'); }
    const html = renderToStaticMarkup(React.createElement(Layout, null, React.createElement(Protected)));
    assert.equal(mounted, state.profile?.systemRole === 'SUPER_ADMIN');
    if (state.profile?.systemRole === 'USER') assert.match(html, /Acesso não autorizado/);
    effects.forEach(fn => fn());
    if (!state.loading && !state.profile) assert.deepEqual(redirects, ['/']);
  }
});
test('dashboard requests real summary and does not calculate revenue', async () => {
  const effects = []; const calls = [];
  const Component = load('components/dashboard-summary.tsx', {
    react: { ...React, useEffect: fn => effects.push(fn) },
    'next/link': ({ children }) => React.createElement('a', null, children),
    '@/lib/api': { api: async path => { calls.push(path); return {}; } },
  }, { window: { addEventListener() {}, removeEventListener() {} } }).default;
  renderToStaticMarkup(React.createElement(Component));
  effects.forEach(fn => fn());
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(calls, ['/dashboard/summary']);
});
test('security audit: no token storage and gateway secrets are write-only', () => {
  const files = [];
  function walk(dir) { for (const entry of fs.readdirSync(dir, { withFileTypes: true })) { if (entry.isDirectory()) walk(`${dir}/${entry.name}`); else files.push(`${dir}/${entry.name}`); } }
  ['app', 'components', 'lib'].forEach(walk);
  const tracking = fs.readFileSync('lib/landing-tracking.tsx', 'utf8');
  assert.match(tracking, /CONSENT_KEY = "kalend:marketing-consent:v1"/);
  assert.match(tracking, /ATTRIBUTION_KEY = "kalend:campaign-attribution:v1"/);
  assert.doesNotMatch(tracking, /Bearer|document\.cookie|password|email|phone|token/i);
  const source = files.filter(file => /\.(tsx?|jsx?)$/.test(file) && !['lib/theme.ts', 'lib/palette.ts', 'lib/landing-tracking.tsx', 'components/theme/theme-provider.tsx', 'components/trial-notice.tsx'].includes(file)).map(file => fs.readFileSync(file, 'utf8')).join('\n');
  assert.doesNotMatch(source, /localStorage|sessionStorage|Bearer|document\.cookie/);
  const palettePreference = fs.readFileSync('lib/palette.ts', 'utf8');
  assert.match(palettePreference, /paletteKey = "kalend:palette"/);
  assert.doesNotMatch(palettePreference, /Bearer|document\.cookie|password|email|phone|token/i);
  const trialPreference = fs.readFileSync("components/trial-notice.tsx", "utf8");
  assert.doesNotMatch(trialPreference, /Bearer|document\.cookie|localStorage|token/i);
  assert.match(trialPreference, /sessionStorage\.setItem\(storageKey, "seen"\)/);
  const gateways = fs.readFileSync('components/gateway-form.tsx', 'utf8');
  assert.doesNotMatch(gateways, /gateway\.(credentials|webhookSecret)\b/);
  assert.match(fs.readFileSync('lib/commercial.ts', 'utf8'), /values\.credentials \? \{ credentials: values\.credentials \} : \{\}/);
  assert.match(gateways, /setCredentials\(""\); setWebhookSecret\(""\)/);
});
test('login form loads me, navigates, clears password and handles invalid credentials', async () => {
  for (const invalid of [false, true]) {
    const calls = []; const messages = []; let cleared = false; let reset = false;
    const { api } = client(() => response(200));
    const Login = load('app/page.tsx', {
      react: { ...React, useState: initial => [initial, value => messages.push(value)], useEffect: () => {}, useCallback: fn => fn, useSyncExternalStore: () => "" },
      'next/navigation': { useRouter: () => ({ replace: path => calls.push(path) }) },
      '@/components/auth-provider': { useAuth: () => ({ reload: async () => { calls.push('me'); return { systemRole: 'SUPER_ADMIN', user: { id: 'admin-fixture' }, memberships: [], selectedCompanyId: null }; } }) },
      '@/lib/api': { ...api, api: async path => { calls.push(path); if (invalid) throw new api.ApiError(401); } },
    }, { FormData: class { get(key) { return key === 'email' ? 'admin@example.test' : 'test-password'; } }, URLSearchParams }).default;
    const tree = Login();
    function findForm(node) { if (!node || typeof node !== 'object') return; if (node.type === 'form') return node; for (const child of React.Children.toArray(node.props?.children)) { const found = findForm(child); if (found) return found; } }
    const password = { set value(value) { cleared = value === ''; } };
    await findForm(tree).props.onSubmit({ preventDefault() {}, currentTarget: { reset() { reset = true; }, elements: { namedItem: () => password } } });
    assert.equal(cleared, true);
    if (invalid) { assert.deepEqual(calls, ['/auth/login']); assert.ok(messages.includes('E-mail ou senha inválidos.')); }
    else { assert.deepEqual(calls, ['/auth/login', 'me', '/super-admin']); assert.equal(reset, true); }
  }
});
test('two independent tabs serialize rotation through the shared lock', async () => {
  let tail = Promise.resolve(); let rotations = 0; let valid = false;
  const navigator = { locks: { request(name, options, work) { const fn = work || options; if (name === "kalend-pwa-write") return fn({}); const next = tail.then(fn); tail = next.catch(() => {}); return next; } } };
  const handler = async path => {
    if (path === '/auth/refresh') { rotations++; await new Promise(resolve => setTimeout(resolve, 5)); valid = true; return response(200); }
    return response(valid ? 200 : 401);
  };
  const first = client(handler, { navigator }); const second = client(handler, { navigator });
  await Promise.all([first.api.api('/companies'), second.api.api('/companies')]);
  assert.equal(rotations, 1);
});

const commercial = load('lib/commercial.ts');
const linkMock = ({ children, href, ...props }) => React.createElement('a', { href, ...props }, children);
const gatewayFixture = (gateway = 'STRIPE', extra = {}) => ({
  gateway, provider: gateway, enabled: false, environment: 'SANDBOX',
  configured: true, webhookConfigured: true, status: 'CONNECTED', lastValidatedAt: null,
  adapterAvailable: true, webhookPath: `/webhooks/${gateway.toLowerCase().replaceAll('_', '-')}`,
  webhookUrl: null, webhookStatus: gateway === 'PAGBANK' ? 'REMOTE_KEY_UNVERIFIED' : 'CONFIGURED_UNVERIFIED',
  recurringConfigured: false,
  capabilities: { checkout: true, recurring: false, nativeIdempotency: true, cancelAtPeriodEnd: true, webhookManagement: false },
  ...extra,
});
function nodes(tree, predicate) {
  const result = [];
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    if (predicate(node)) result.push(node);
    React.Children.toArray(node.props?.children).forEach(visit);
  }
  visit(tree); return result;
}
const textOf = tree => renderToStaticMarkup(tree);
function harness(file, name, mocks = {}, globals = {}) {
  const state = []; const refs = []; let cursor = 0; let refCursor = 0;
  const hooks = { ...React,
    useState(initial) { const index = cursor++; if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial; return [state[index], value => { state[index] = typeof value === 'function' ? value(state[index]) : value; }]; },
    useRef(initial) { const index = refCursor++; refs[index] ??= { current: initial }; return refs[index]; },
    useEffect() {}, useCallback: fn => fn, useMemo: fn => fn(),
  };
  const Component = load(file, { react: hooks, 'next/link': linkMock, ...mocks }, { window: { confirm: () => true, dispatchEvent() {}, addEventListener() {}, removeEventListener() {} }, Event, crypto: { randomUUID: () => 'operation-id' }, ...globals })[name];
  return { render(props) { cursor = 0; refCursor = 0; return Component(props); }, state };
}
const button = (tree, label) => nodes(tree, n => n.type === 'button' && textOf(n).includes(label))[0];
const input = (tree, type) => nodes(tree, n => n.type === 'input' && n.props.type === type);

test('four gateway cards link to individual configuration, without invented statuses', () => {
  const { GatewayCards } = load('components/gateway-cards.tsx', { 'next/link': linkMock });
  const html = textOf(React.createElement(GatewayCards, { gateways: Object.keys(commercial.gatewayNames).map(g => gatewayFixture(g)) }));
  for (const [id, name] of Object.entries(commercial.gatewayNames)) {
    assert.ok(html.includes(name)); assert.ok(html.includes(`/pagamentos/${id}`));
  }
  assert.doesNotMatch(html, /type="password"|Webhook conectado/);
  const missing = textOf(React.createElement(GatewayCards, { gateways: [] }));
  assert.match(missing, /Configuração não retornada/); assert.doesNotMatch(missing, /Desabilitado|Sandbox/);
});

test('gateway patch omits empty secrets; environment switch demands replacements; PagBank never sends webhook secret', () => {
  const values = { environment: 'SANDBOX', credentials: '', webhookSecret: '', recurringCredentials: '', recurringEnabled: false };
  const patch = commercial.gatewayPatch(gatewayFixture(), values);
  assert.equal('credentials' in patch, false); assert.equal('webhookSecret' in patch, false);
  assert.throws(() => commercial.gatewayPatch(gatewayFixture(), { ...values, environment: 'PRODUCTION' }));
  const pagbank = commercial.gatewayPatch(gatewayFixture('PAGBANK'), { ...values, credentials: 'new-input', webhookSecret: 'not-allowed', recurringCredentials: 'recurring-input' });
  assert.equal('webhookSecret' in pagbank, false); assert.equal(pagbank.recurringCredentials, 'recurring-input');
});

test('gateway form ignores returned secrets and clears submitted secrets after success and failure', async () => {
  for (const fail of [false, true]) {
    const calls = [];
    const h = harness('components/gateway-form.tsx', 'GatewayForm', { '@/lib/api': { API_URL: 'https://api-dev.kalend.tech', jsonBody: value => ({ body: JSON.stringify(value) }), api: async (path, init) => { calls.push({ path, init }); if (fail) throw new Error('Falha sanitizada'); return gatewayFixture(); } } });
    const props = { gateway: gatewayFixture('STRIPE', { credentials: 'NEVER_RENDER', webhookSecret: 'NEVER_RENDER' }), saved() {} };
    let tree = h.render(props);
    assert.ok(input(tree, 'password').every(n => n.props.value === ''));
    assert.doesNotMatch(textOf(tree), /NEVER_RENDER|\*\*\*\*/);
    input(tree, 'password')[0].props.onChange({ target: { value: 'write-only-input' } });
    tree = h.render(props);
    await nodes(tree, n => n.type === 'form')[0].props.onSubmit({ preventDefault() {} });
    assert.equal(JSON.parse(calls[0].init.body).credentials, 'write-only-input');
    assert.equal('webhookSecret' in JSON.parse(calls[0].init.body), false);
    tree = h.render(props); assert.ok(input(tree, 'password').every(n => n.props.value === ''));
    assert.match(textOf(tree), fail ? /Falha sanitizada/ : /Configuração salva/);
  }
});

test('PagBank test shows separate capabilities and re-reads authoritative state even on test failure', async () => {
  for (const fail of [false, true]) {
    const calls = []; let saved;
    const h = harness('components/gateway-form.tsx', 'GatewayForm', { '@/lib/api': { API_URL: 'https://api-dev.kalend.tech', api: async (path, init) => {
      calls.push([path, init?.method]);
      if (path.endsWith('/test')) { if (fail) throw new Error('Teste indisponível'); return { connected: true, checks: { credentials: 'CREDENTIALS_VALID', webhook: 'UNVERIFIED', reconciliation: 'RECONCILIATION_UNVERIFIED' } }; }
      return gatewayFixture('PAGBANK', { status: fail ? 'FAILED' : 'CONNECTED' });
    } } });
    const props = { gateway: gatewayFixture('PAGBANK'), saved: value => { saved = value; } };
    await button(h.render(props), 'Testar conexão').props.onClick();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(calls, [['/payment-gateways/PAGBANK/test', 'POST'], ['/payment-gateways/PAGBANK', undefined]]);
    const html = textOf(h.render({ ...props, gateway: saved }));
    assert.match(html, /entrega não verificada/);
    assert.match(html, fail ? /Teste indisponível/ : /Reconciliação não homologada/);
    assert.doesNotMatch(html, /Webhook conectado|totalmente operacional/);
  }
});

test('gateway page loads the selected provider and rejects unknown routes without API calls', async () => {
  for (const id of ['ASAAS', 'UNKNOWN']) {
    const effects = []; const calls = [];
    const Page = load('app/super-admin/configuracoes/pagamentos/[gateway]/page.tsx', {
      react: { ...React, useEffect: fn => effects.push(fn) }, 'next/link': linkMock,
      'next/navigation': { useParams: () => ({ gateway: id }) },
      '@/components/admin-section': { AdminSection: ({ children }) => children },
      '@/components/gateway-form': { GatewayForm: () => null },
      '@/lib/api': { api: async path => { calls.push(path); return gatewayFixture('ASAAS'); } },
    });
    assert.match(textOf(React.createElement(Page.default)), /Carregando configuração/);
    effects.forEach(fn => fn()); await new Promise(resolve => setTimeout(resolve, 10));
    assert.deepEqual(calls, id === 'ASAAS' ? ['/payment-gateways/ASAAS'] : []);
  }
});

test('gateway list exposes loading and retry after sanitized error', async () => {
  const h = harness('app/super-admin/configuracoes/pagamentos/page.tsx', 'default', {
    '@/components/admin-section': { AdminSection: ({ children }) => children },
    '@/lib/api': { api: async () => { throw new Error('Falha de conexão'); } },
  });
  assert.match(textOf(h.render()), /Carregando gateways/);
  await button(h.render(), 'Atualizar').props.onClick();
  await new Promise(resolve => setImmediate(resolve));
  const html = textOf(h.render()); assert.match(html, /role="alert"/); assert.match(html, /Tentar novamente/);
});

const planFixture = (id, name) => ({ id, name, code: id, description: null, monthlyPriceCents: 12900, yearlyPriceCents: null, trialEnabled: true, trialDays: 14, isActive: true, isPublic: true, badge: null, isFeatured: false, displayOrder: 0, maxProfessionals: null, maxClients: null, maxUnits: null, maxMessages: null, features: [] });
const regularizationFixture = () => ({ serverNow: "2026-10-01T12:00:00Z", trial: {active:false,endsAt:"2026-01-01T00:00:00Z",remainingDays:0,expired:true}, financial:{requiresAction:false,status:"TRIAL_EXPIRED"}, context:{companyId:"company",role:"OWNER"}, companyId: 'company',
  subscription: { id: 'trial', status: 'TRIALING', planId: 'premium', planName: 'Premium', billingInterval: 'MONTHLY', trialStartedAt: null, trialEndsAt: '2026-01-01T00:00:00Z', currentPeriodEnd: null, graceEndsAt: null, cancelAtPeriodEnd: false },
  plans: [planFixture('premium', 'Premium'), planFixture('pro', 'Pro')],
  gateways: [{ provider: 'STRIPE', environment: 'SANDBOX', capabilities: gatewayFixture().capabilities }], pendingCheckout: null,
});

test('account plans page goes straight to plan selection and keeps management outside the page', () => {
  let panelProps;
  const profile = { user: { id: 'owner' }, systemRole: 'USER', selectedCompanyId: 'company', memberships: [{ role: 'OWNER', company: { id: 'company', name: 'Empresa QA' } }] };
  const Page = load('components/plans/billing-page.tsx', {
    'next/link': linkMock,
    '@/components/auth-provider': { useAuth: () => ({ profile, loading: false, error: '', reload() {} }) },
    '@/components/regularization-panel': { RegularizationPanel: props => { panelProps = props; return React.createElement('section', null, 'CATÁLOGO + CHECKOUT'); } },
    '@/components/theme/theme-control': { ThemeControl: () => React.createElement('span', null, 'TEMA') },
  }).BillingPage;
  const html = textOf(React.createElement(Page));
  assert.match(html, /Escolha seu plano/);
  assert.match(html, /Encontre a opção ideal para o seu negócio/);
  assert.match(html, /CATÁLOGO \+ CHECKOUT/);
  assert.doesNotMatch(html, /Minha conta \/ Selecionar empresa|Escolha o plano para o próximo passo|Explorar planos|TEMA/);
  assert.equal(panelProps.companyId, 'company');
  assert.equal(panelProps.recovery, false);
  assert.equal(panelProps.plansOnly, true);
});

test('plans-only regularization view hides subscription management while preserving account cancellation', () => {
  const state = regularizationFixture();
  const h = harness('components/regularization-panel.tsx', 'RegularizationPanel', {
    '@/components/auth-provider': { useAuth: () => ({ profile: { user: { id: 'owner' } } }) },
    '@/lib/api': { jsonBody: value => ({ body: JSON.stringify(value) }), tenantApi: async () => state },
  });
  const clean = textOf(h.render({ companyId: 'company', state, plansOnly: true }));
  assert.match(clean, /Premium/);
  assert.match(clean, /Teste disponível: 14 dias/);
  assert.doesNotMatch(clean, /Assinatura e pagamentos|Atualizar estado|Em trial|Acesso comercial permitido|Sua sessão permanece autenticada|Cancelar assinatura imediatamente|não há troca com prorrata/);
  const account = textOf(h.render({ companyId: 'company', state }));
  assert.match(account, /Assinatura e pagamentos/);
  assert.match(account, /Cancelar assinatura imediatamente/);
});

test('expired Premium trial submits only the requested Pro checkout terms and displayed price', async () => {
  const calls = []; let data = regularizationFixture();
  const h = harness('components/regularization-panel.tsx', 'RegularizationPanel', { '@/lib/api': { jsonBody: value => ({ body: JSON.stringify(value) }), tenantApi: async (company, path, init) => {
    calls.push({ company, path, init });
    if (path === '/billing/checkout') { data = { ...data, pendingCheckout: { id: 'payment', planId: 'pro', gateway: 'STRIPE', billingInterval: 'MONTHLY', checkoutUrl: 'https://checkout.stripe.com/test', creationState: 'CREATED' } }; return data.pendingCheckout; }
    return data;
  } } });
  const props = { companyId: 'company' };
  await button(h.render(props), 'Atualizar estado').props.onClick();
  await new Promise(resolve => setImmediate(resolve));
  let tree = h.render(props); assert.match(textOf(tree), /Trial encerrado/);
  assert.ok(input(tree, 'radio').every(n => !n.props.checked));
  const catalog = nodes(tree, n => typeof n.type === 'function' && n.type.name === 'PlanCatalog')[0];
  catalog.props.onSelect(data.plans.find(plan => plan.id === 'pro'));
  nodes(tree, n => n.type === 'select')[0].props.onChange({ target: { value: 'STRIPE' } });
  tree = h.render(props);
  const { PlanCatalog } = load('components/plans/plan-catalog.tsx');
  const renderedCatalog = PlanCatalog({ ...catalog.props, plans: [data.plans.find(plan => plan.id === 'pro')] });
  assert.equal(nodes(renderedCatalog, n => n.type === 'input' && n.props.name === 'billing-interval').length, 1);
  await nodes(tree, n => n.type === 'form')[0].props.onSubmit({ preventDefault() {} });
  const checkout = calls.find(c => c.path === '/billing/checkout');
  assert.deepEqual(JSON.parse(checkout.init.body), { planId: 'pro', billingInterval: 'MONTHLY', gateway: 'STRIPE', idempotencyKey: 'operation-id', recurring: false, expectedAmountCents: 12900 });
  assert.match(textOf(h.render(props)), /Continuar pagamento/);
  assert.equal(nodes(h.render(props), n => n.type === 'form').length, 0);
});

test('uncertain checkout does not provide a retry purchase or unsafe external link', () => {
  const { PendingPayment } = load('components/regularization-panel.tsx', { '@/lib/api': {} });
  for (const creationState of ['UNCERTAIN', 'CREATING', 'READY']) {
    const html = textOf(React.createElement(PendingPayment, { payment: { id: 'payment', gateway: 'STRIPE', billingInterval: 'MONTHLY', creationState, checkoutUrl: 'https://checkout.stripe.com/test' } }));
    assert.doesNotMatch(html, /href=/); assert.match(html, /reconciliação/);
  }
  for (const url of ['javascript:alert(1)', 'https://user:password@example.test', 'http://example.test']) assert.equal(commercial.safeHttpsUrl(url), null);
});

test('commercial 403 is sanitized, dispatched once and never refreshes or logs out', async () => {
  const payload = { code: 'PLAN_LIMIT_REACHED', feature: 'professionals', current: 5, limit: 5, upgradeRequired: true, secret: 'NEVER_RENDER' };
  const { api, calls, events } = client(() => response(403, payload));
  await assert.rejects(api.api('/existing-resource'), error => error.issue.code === payload.code && error.issue.current === 5 && !JSON.stringify(error.issue).includes('NEVER_RENDER'));
  assert.equal(calls.length, 1); assert.deepEqual(events, ['kalend:commercial-issue']);
});

test('tenant access 403 refreshes the auth profile so stale company selection is removed', async () => {
  const { api, calls, events } = client(() => response(403, {
    code: 'TENANT_ACCESS_REQUIRED',
    message: 'Selecione uma empresa autorizada.',
  }));
  await assert.rejects(api.api('/tenant/resource'), error =>
    error.status === 403 && error.errorCode === 'TENANT_ACCESS_REQUIRED');
  assert.equal(calls.length, 1);
  assert.deepEqual(events, ['kalend:tenant-changed']);
});

test('NO_ACTIVE_COMPANY ends local auth state and redirects protected routes to login with a friendly notice', async () => {
  const redirects = [];
  const { api, events } = client(() => response(403, {
    code: 'NO_ACTIVE_COMPANY',
    message: 'Esta conta não possui uma empresa vinculada.',
  }), { window: { dispatchEvent: event => events.push(event.type), location: { pathname: '/conta', replace: value => redirects.push(value) } } });
  await assert.rejects(api.api('/auth/me'), error =>
    error.status === 403 && error.errorCode === 'NO_ACTIVE_COMPANY' && error.message === 'Esta conta não possui uma empresa vinculada.');
  assert.ok(events.includes('kalend:session-ended'));
  assert.deepEqual(redirects, ['/?reason=no-active-company']);
});

test('Super Admin user list shows access status for orphan accounts and keeps their management actions visible', () => {
  const date = '2026-10-13T12:00:00.000Z';
  const company = { id: 'company-a', name: 'Empresa A', slug: 'empresa-a', status: 'ACTIVE', isActive: true };
  const users = [
    { id: 'admin', name: 'Super Admin', email: 'admin@example.test', phone: null, isActive: true, accountActive: true, canAuthenticate: true, canAccessTenant: true, isSuperAdmin: true, createdAt: date, updatedAt: date, memberships: [] },
    { id: 'orphan', name: 'Usuário órfão', email: 'orphan@example.test', phone: null, isActive: false, accountActive: true, canAuthenticate: false, canAccessTenant: false, isSuperAdmin: false, createdAt: date, updatedAt: date, memberships: [] },
    { id: 'linked', name: 'OWNER ativo', email: 'owner@example.test', phone: null, isActive: true, accountActive: true, canAuthenticate: true, canAccessTenant: true, isSuperAdmin: false, createdAt: date, updatedAt: date, memberships: [{ id: 'membership', role: 'OWNER', isActive: true, hasAccess: true, isLinked: true, createdAt: date, company }] },
  ];
  const summary = { total: 3, active: 2, inactive: 1, superAdmins: 1, owners: 1, professionals: 0, clients: 0 };
  let state = 0;
  const stateValues = [users, summary, '', false, '', [], false, null, { name: '', phone: '', isActive: false, memberships: [] }, null, '', false, ''];
  const react = { ...React, useState: () => [stateValues[state++], () => {}], useEffect: () => {}, useMemo: fn => fn(), useCallback: fn => fn };
  const Page = load('app/super-admin/usuarios/page.tsx', {
    react,
    '@/lib/api': { apiFetch: async () => response(200, []) },
  }).default;
  const html = renderToStaticMarkup(React.createElement(Page));
  assert.match(html, /Usuário órfão/);
  assert.match(html, /orphan@example\.test/);
  assert.match(html, /Sem empresa/);
  assert.match(html, /Usuários ativos<\/span><strong>2/);
  assert.match(html, /Inativos<\/span><strong>1/);
  assert.match(html, /aria-label="Editar usuário Usuário órfão"/);
  assert.match(html, /aria-label="Excluir usuário Usuário órfão"/);
  assert.match(html, /Super Admin/);
});

test('user deletion requires normalized email, handles API errors, removes the row and refetches', () => {
  const source = fs.readFileSync('app/super-admin/usuarios/page.tsx', 'utf8');
  const deletion = source.match(/async function deleteUser\(\) \{([\s\S]*?)\n  \}/)?.[1];
  assert.ok(deletion);
  assert.match(deletion, /deleteConfirmation\.trim\(\)\.toLowerCase\(\) !== deleteTarget\.email\.trim\(\)\.toLowerCase\(\)/);
  assert.match(deletion, /method: "DELETE"/);
  assert.match(deletion, /if \(!response\.ok\)/);
  assert.match(deletion, /setUsers\(\(current\) => current\.filter\(\(user\) => user\.id !== deleteTarget\.id\)\)/);
  assert.match(deletion, /await loadData\(\)/);
  assert.match(source, /disabled=\{actionBusy \|\| deleteConfirmation\.trim\(\)\.toLowerCase\(\) !== deleteTarget\.email\.trim\(\)\.toLowerCase\(\)\}/);
});

test('reusable limit notice shows actual usage and grants commercial link only to managers', () => {
  const { PlanLimitNotice } = load('components/commercial-notice.tsx', { 'next/link': linkMock, './auth-provider': {} });
  const issue = { code: 'PLAN_LIMIT_REACHED', feature: 'professionals', current: 5, limit: 5, upgradeRequired: true };
  const html = textOf(React.createElement(PlanLimitNotice, { issue, canManage: true }));
  assert.match(html, /profissionais/); assert.match(html, /Uso atual: 5/); assert.match(html, /Limite: 5/); assert.match(html, /href="\/conta"/);
  assert.doesNotMatch(textOf(React.createElement(PlanLimitNotice, { issue })), /href=/);
});

test('tenant guard for commercial flow uses auth/me, allowing suspended company and blocking stale selection', async () => {
  const { api, calls } = client(path => response(200, path === '/auth/me' ? { selectedCompanyId: 'company' } : regularizationFixture()));
  await api.tenantApi('company', '/billing/regularization');
  assert.deepEqual(calls.map(c => c.path), ['/auth/me', '/billing/regularization']);
  await assert.rejects(api.tenantApi('different-company', '/billing/checkout', { method: 'POST' }));
  assert.equal(calls.filter(c => c.path === '/billing/checkout').length, 0);
});

test('subscription details preserve backend status despite dates and distinguish partial from full refunds', () => {
  const { SubscriptionView } = load('components/subscription-view.tsx');
  const base = { id: 'sub', status: 'ACTIVE', billingInterval: 'MONTHLY', gateway: 'STRIPE', environment: 'SANDBOX', trialStartedAt: null, trialEndsAt: null, currentPeriodStart: null, currentPeriodEnd: '2001-01-01T00:00:00Z', graceEndsAt: null, canceledAt: null, cancellationRequestedAt: null, cancelAtPeriodEnd: false, createdAt: '2000-01-01T00:00:00Z', company: { name: 'Example' }, plan: { name: 'Pro' }, payments: [{ id: 'partial', status: 'APPROVED', amountCents: 10000, refundedAmountCents: 2000, gateway: 'STRIPE', environment: 'SANDBOX', periodStart: null, periodEnd: null }, { id: 'full', status: 'REFUNDED', amountCents: 10000, refundedAmountCents: 10000, gateway: 'STRIPE', environment: 'SANDBOX', periodStart: null, periodEnd: null }] };
  const html = textOf(React.createElement(SubscriptionView, { data: base }));
  assert.match(html, /Ativa/); assert.match(html, /Estorno parcial/); assert.match(html, /Estorno total/);
  for (const status of ['PENDING', 'SUSPENDED', 'PAST_DUE', 'TRIALING', 'CANCELED', 'EXPIRED']) assert.ok(textOf(React.createElement(SubscriptionView, { data: { ...base, status } })).includes(commercial.commercialStatuses[status]));
});

test('plan creation includes public visibility/messages and trial settings without seeded features', async () => {
  const calls = [];
  const h = harness('app/super-admin/planos/novo/page.tsx', 'default', {
    'next/navigation': { useRouter: () => ({ push() {}, refresh() {} }) },
    '@/lib/api': { apiFetch: async (path, init) => { calls.push({ path, init }); return response(201); } },
  });
  h.render();
  // Existing form state: name, code, description, monthly price, yearly price, trial flag/days.
  h.state[0] = 'Pro'; h.state[1] = 'pro'; h.state[3] = '129,00';
  let tree = h.render();
  const messages = nodes(tree, n => n.type === 'label' && textOf(n).includes('Limite de mensagens'))[0];
  nodes(messages, n => n.type === 'input')[0].props.onChange({ target: { value: '0' } });
  const visibility = input(tree, 'checkbox')[0]; visibility.props.onChange({ target: { checked: false } });
  tree = h.render();
  assert.match(textOf(tree), /não altera retroativamente trials já iniciados/);
  await nodes(tree, n => n.type === 'form')[0].props.onSubmit({ preventDefault() {} });
  const payload = JSON.parse(calls[0].init.body);
  assert.equal(payload.isPublic, false); assert.equal(payload.maxMessages, 0); assert.equal(payload.monthlyPriceCents, 12900); assert.deepEqual(payload.features, []);
});

test('missing API URL fails before fetch; no production fallback', async () => {
  let fetched = false;
  const api = load('lib/api.ts', {}, { process: { env: {} }, fetch: async () => { fetched = true; } });
  await assert.rejects(api.api('/auth/login'), /NEXT_PUBLIC_API_URL/); assert.equal(fetched, false);
});


test('zero price is shown as unconfigured and cannot start monthly or annual checkout', () => {
  const plan = { ...planFixture('free', 'Free'), monthlyPriceCents: 0, yearlyPriceCents: 0 };
  const data = { ...regularizationFixture(), plans: [plan] };
  const h = harness('components/regularization-panel.tsx', 'RegularizationPanel', { '@/lib/api': {} });
  h.state[0] = data; h.state[1] = false; h.state[5] = 'free'; h.state[7] = 'STRIPE';
  const tree = h.render({ companyId: 'company' });
  assert.match(textOf(tree), /Preço não configurado para este intervalo/);
  assert.equal(button(tree, 'Iniciar checkout').props.disabled, true);
  const catalog = nodes(tree, n => typeof n.type === 'function' && n.type.name === 'PlanCatalog')[0];
  const { PlanCatalog } = load('components/plans/plan-catalog.tsx');
  assert.equal(nodes(PlanCatalog(catalog.props), n => n.type === 'input' && n.props.name === 'billing-interval').length, 1);
});

test('administrative identity comes from the authenticated shared shell', () => {
  const layout = fs.readFileSync('app/super-admin/layout.tsx', 'utf8');
  assert.match(layout, /useAuth\(\)/); assert.match(layout, /profile=\{profile\}/);
  const header = fs.readFileSync('components/super-admin/header.tsx', 'utf8');
  assert.match(header, /profile\.user\.name/); assert.doesNotMatch(header, /notification-button|<strong>Administrador<\/strong>/);
});


test('hosted gateway forms show only provider-specific server credentials and webhook instructions', async () => {
  const labels = { STRIPE: 'Chave secreta da API Stripe', MERCADO_PAGO: 'Access Token do Mercado Pago', ASAAS: 'Chave de API Asaas', PAGBANK: 'Token de API do Checkout PagBank' };
  for (const [gateway, label] of Object.entries(labels)) {
    let submitted;
    const h = harness('components/gateway-form.tsx', 'GatewayForm', { '@/lib/api': { API_URL: 'https://api-dev.kalend.tech', jsonBody: value => ({ body: JSON.stringify(value) }), api: async (_path, init) => { submitted = JSON.parse(init.body); return gatewayFixture(gateway); } } });
    const props = { gateway: gatewayFixture(gateway, { publicId: 'legacy-hidden' }), saved() {} };
    let tree = h.render(props);
    assert.match(textOf(tree), new RegExp(label));
    assert.doesNotMatch(textOf(tree), /Identificação pública/);
    assert.equal(input(tree, 'text').length, 0);
    input(tree, 'password')[0].props.onChange({ target: { value: 'write-only-fixture' } });
    tree = h.render(props);
    await nodes(tree, n => n.type === 'form')[0].props.onSubmit({ preventDefault() {} });
    assert.equal(submitted.publicId, undefined);
    assert.equal(submitted.credentials, 'write-only-fixture');
    assert.equal('webhookSecret' in submitted, false);
    assert.doesNotMatch(textOf(tree), /legacy-hidden/);
  }
  const stripe = harness('components/gateway-form.tsx', 'GatewayForm', { '@/lib/api': { API_URL: 'https://api-dev.kalend.tech' } });
  const stripeHtml = textOf(stripe.render({ gateway: gatewayFixture('STRIPE'), saved() {} }));
  assert.match(stripeHtml, /whsec_/); assert.match(stripeHtml, /checkout\.session\.completed/);
  assert.match(stripeHtml, /https:\/\/api-dev\.kalend\.tech\/webhooks\/stripe/);
  const asaas = harness('components/gateway-form.tsx', 'GatewayForm', { '@/lib/api': { API_URL: 'https://api-dev.kalend.tech' } });
  const asaasTree = asaas.render({ gateway: gatewayFixture('ASAAS', { webhookConfigured: false }), saved() {}, webhookMode: true });
  const asaasToken = input(asaasTree, 'password').find(field => field.props.maxLength === 255);
  assert.equal(asaasToken.props.minLength, 32); assert.equal(asaasToken.props.required, true); assert.equal(asaasToken.props.pattern, "\\S+");
});


test('operational requests bind to the rendered unit, preserve headers and block stale forms before sending', async () => {
 let selectedUnitId=null;
 const {api,calls}=client(path=>response(200,path==='/auth/me'?{selectedCompanyId:'company',selectedUnitId,user:{id:'user'}}:{ok:true}));
 await api.tenantApi('company','/operations/board',undefined,'user');
 assert.equal(calls.at(-1).headers['X-Kalend-Unit'],'main');
 selectedUnitId='branch';
 const count=calls.filter(c=>c.path==='/operations/board').length;
 await assert.rejects(api.tenantApi('company','/operations/board',undefined,'user'),e=>e.errorCode==='UNIT_CONTEXT_CHANGED');
 assert.equal(calls.filter(c=>c.path==='/operations/board').length,count);
 for(const headers of [{'Content-Type':'application/json','x-kalend-unit':'forged'},[['Content-Type','application/json'],['X-Kalend-Unit','forged']],new Headers({'Content-Type':'application/json','X-Kalend-Unit':'forged'})]){
  await api.tenantApi('company','/operations/sales',{method:'POST',headers},'user','branch');
  assert.equal(calls.at(-1).headers['X-Kalend-Unit'],'branch');
  assert.equal(Object.keys(calls.at(-1).headers).filter(k=>k.toLowerCase()==='x-kalend-unit').length,1);
  assert.equal(Object.entries(calls.at(-1).headers).find(([k])=>k.toLowerCase()==='content-type')[1],'application/json');
 }
 for(const path of ['/campaigns?from=2026-12-01','/resources?active=true','/reviews?']) {
  await api.tenantApi('company',path,undefined,'user','branch');
  assert.equal(calls.at(-1).headers['X-Kalend-Unit'],'branch');
  const requests=calls.filter(call=>call.path===path).length;
  await assert.rejects(api.tenantApi('company',path,undefined,'user'),e=>e.errorCode==='UNIT_CONTEXT_CHANGED');
  assert.equal(calls.filter(call=>call.path===path).length,requests);
 }
 await api.tenantApi('company','/billing/regularization',undefined,'user');
 assert.equal(calls.at(-1).headers,undefined);
});
test('unit denial and context changes never invalidate the company commercial gate',async()=>{
 const denied=client(()=>response(403,{code:'UNIT_ACCESS_REQUIRED'}));
 await assert.rejects(denied.api.api('/operations/board'),e=>e.status===403);
 assert.deepEqual(denied.events,['kalend:unit-access-required']);
 const changed=client(()=>response(409,{code:'UNIT_CONTEXT_CHANGED'}));
 await assert.rejects(changed.api.api('/operations/board'),e=>e.status===409);
 assert.deepEqual(changed.events,['kalend:unit-changed']);
 const tenant=client(()=>response(403,{code:'TENANT_ACCESS_REQUIRED'}));
 await assert.rejects(tenant.api.api('/operations/board'),e=>e.status===403);
 assert.deepEqual(tenant.events,['kalend:tenant-changed']);
});

test('contract recovery sends the displayed amount and locks the original plan and provider', async () => {
  const quote = {
    planId: 'retired-plan', planName: 'Plano contratado', amountCents: 7900,
    billingInterval: 'MONTHLY', provider: 'STRIPE', environment: 'SANDBOX',
  };
  const state = { ...regularizationFixture(), pendingCheckout: null, recoveryQuote: quote };
  const calls = [];
  const h = harness('components/regularization-panel.tsx', 'RegularizationPanel', {
    '@/lib/api': {
      jsonBody: value => ({ body: JSON.stringify(value) }),
      tenantApi: async (_company, path, init) => { calls.push({ path, init }); return state; },
    },
  });
  const props = { companyId: 'company', state, recovery: true };
  const tree = h.render(props);
  assert.match(textOf(tree), /Plano contratado/);
  assert.match(textOf(tree), /79,00/);
  assert.equal(nodes(tree, n => n.type === 'select').length, 0);
  assert.equal(input(tree, 'checkbox').length, 0);
  await nodes(tree, n => n.type === 'form')[0].props.onSubmit({ preventDefault() {} });
  assert.deepEqual(JSON.parse(calls.find(c => c.path === '/billing/checkout').init.body), {
    planId: 'retired-plan', billingInterval: 'MONTHLY', gateway: 'STRIPE',
    idempotencyKey: 'operation-id', recurring: false, expectedAmountCents: 7900,
  });
});

test('checkout after public signup sends the currently displayed catalog amount', async () => {
  const state = { ...regularizationFixture(), recommendedPlanId: 'premium', subscription: null };
  const calls = [];
  const h = harness('components/regularization-panel.tsx', 'RegularizationPanel', {
    '@/lib/api': {
      jsonBody: value => ({ body: JSON.stringify(value) }),
      tenantApi: async (_company, path, init) => { calls.push({ path, init }); return state; },
    },
  });
  const props = { companyId: 'company', state };
  let tree = h.render(props);
  nodes(tree, node => node.type === 'select')[0].props.onChange({ target: { value: 'STRIPE' } });
  tree = h.render(props);
  await nodes(tree, node => node.type === 'form')[0].props.onSubmit({ preventDefault() {} });
  const checkout = JSON.parse(calls.find(call => call.path === '/billing/checkout').init.body);
  assert.equal(checkout.planId, 'premium');
  assert.equal(checkout.expectedAmountCents, state.plans[0].monthlyPriceCents);
});

test('branch staff can see the subscription but cannot open commercial actions', () => {
  const state = { ...regularizationFixture(), billingManagementAllowed: false };
  const h = harness('components/regularization-panel.tsx', 'RegularizationPanel', { '@/lib/api': {} });
  const tree = h.render({ companyId: 'company', state });
  assert.match(textOf(tree), /Solicite a gestão da assinatura/);
  assert.doesNotMatch(textOf(tree), /Cancelar assinatura imediatamente|Iniciar checkout|Revisar escolha e continuar/);
  assert.equal(nodes(tree, n => n.type === 'form').length, 0);
});


test('checkout conflicts show the actionable reason without echoing an API payload', async () => {
  for (const [code, message] of [
    ['CHECKOUT_PLAN_CAPACITY_EXCEEDED', /uso atual da empresa/],
    ['CHECKOUT_PRICE_CHANGED', /Revise o preço atualizado/],
  ]) {
    const { api } = client(() => response(409, { code, message: 'INTERNAL_DIAGNOSTIC' }));
    await assert.rejects(api.api('/billing/checkout', { method: 'POST' }), err =>
      err.errorCode === code && message.test(err.message) && !err.message.includes('INTERNAL_DIAGNOSTIC'));
  }
});

test('billing can request a scheduled end only when the contract advertises that capability', async () => {
  const calls = [];
  const fixture = regularizationFixture();
  const state = { ...fixture, subscription: { ...fixture.subscription, status: 'ACTIVE', canCancelAtPeriodEnd: true } };
  const h = harness('components/regularization-panel.tsx', 'RegularizationPanel', {
    '@/lib/api': {
      jsonBody: value => ({ body: JSON.stringify(value) }),
      tenantApi: async (_company, path, init) => { calls.push({ path, init }); return state; },
    },
  }, { window: { confirm: () => true } });
  const props = { companyId: 'company', state };
  button(h.render(props), 'Encerrar ao fim do período pago').props.onClick();
  await new Promise(resolve => setImmediate(resolve));
  const call = calls.find(item => item.path.endsWith('/cancel'));
  assert.deepEqual(JSON.parse(call.init.body), { atPeriodEnd: true });
  const unsupported = h.render({ ...props, state: { ...state, subscription: {
    ...state.subscription, canCancelAtPeriodEnd: false,
  } } });
  assert.doesNotMatch(textOf(unsupported), /Encerrar ao fim do período pago/);
});

test('mobile checkout refreshes on app resume and browser page restoration', async () => {
  const handlers = new Map();
  const target = {
    addEventListener: (name, callback) => handlers.set(name, callback),
    removeEventListener: name => handlers.delete(name),
  };
  const document = { ...target, visibilityState: 'hidden' };
  const effects = [];
  const refreshes = [];
  const { RegularizationPanel } = load('components/regularization-panel.tsx', {
    react: { ...React, useState: state => [state, () => {}], useRef: current => ({ current }),
      useEffect: effect => effects.push(effect), useCallback: callback => callback },
    '@/lib/commercial-state': { getCommercialState: async (_company, _user, refresh) => {
      refreshes.push(refresh);
      return regularizationFixture();
    } },
  }, { window: target, document });
  RegularizationPanel({ companyId: 'company' });
  const cleanup = effects[0]();
  handlers.get('visibilitychange')();
  assert.deepEqual(refreshes, []);
  document.visibilityState = 'visible';
  handlers.get('visibilitychange')();
  handlers.get('pageshow')({ persisted: false });
  handlers.get('pageshow')({ persisted: true });
  cleanup();
  assert.deepEqual(refreshes, [true, true]);
  assert.equal(handlers.size, 0);
});

test('SaaS addon checkout sends the quoted price and a stable intent key', async () => {
  const calls = [];
  const state = {
    canPurchase: true, canChangePlan: true,
    offers: [{ id: 'addon', name: 'Profissional adicional', unitPriceCents: 1500, maxQuantity: 4, billingInterval: 'MONTHLY' }],
    orders: [],
  };
  const h = harness('components/plans/saas-amendments-panel.tsx', 'SaasAmendmentsPanel', {
    '@/lib/api': {
      jsonBody: value => ({ body: JSON.stringify(value) }),
      tenantApi: async (companyId, path, init) => {
        calls.push({ companyId, path, init });
        if (path.endsWith('/quote')) return { name: 'Profissional adicional', startsAt: '2026-12-12',
          endsAt: '2027-01-01', debitCents: 890, creditCents: 0, amountCents: 890 };
        return state;
      },
    },
  });
  h.state[0] = state;
  const props = { companyId: 'company', plans: [] };
  const form = h.render(props);
  nodes(form, n => n.type === 'select')[0].props.onChange({ target: { value: 'addon' } });
  button(h.render(props), 'Cotar adicional').props.onClick();
  await new Promise(resolve => setImmediate(resolve));
  const preview = h.render(props);
  assert.match(textOf(preview), /8,90/);
  button(preview, 'Confirmar e gerar checkout').props.onClick();
  await new Promise(resolve => setImmediate(resolve));
  const charge = calls.find(call => call.path.endsWith('/checkout'));
  assert.equal(charge.companyId, 'company');
  assert.deepEqual(JSON.parse(charge.init.body), {
    kind: 'ADDON', offerId: 'addon', quantity: 1,
    expectedAmountCents: 890, idempotencyKey: 'operation-id',
  });
});
