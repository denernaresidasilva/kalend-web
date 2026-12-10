/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
function load(file, mocks = {}, globals = {}) {
  const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, esModuleInterop: true, experimentalDecorators: true } }).outputText;
  const loaded = { exports: {} };
  vm.runInNewContext(compiled, { module: loaded, exports: loaded.exports, require: id => {
    if (id in mocks) return mocks[id];
    if (id.startsWith('@/') || id.startsWith('.')) {
      const base = (id.startsWith('@/') ? id.slice(2) : path.join(path.dirname(file), id)).replace(/\.js$/, '');
      return load(['.ts', '.tsx'].map(ext => base + ext).find(file => fs.existsSync(file)), mocks, globals);
    }
    return require(id);
  }, process: { env: { NEXT_PUBLIC_API_URL: 'https://local.example.test' } }, setTimeout, clearTimeout, URL, AbortController, Error, Buffer, ...globals }, { filename: file });
  return loaded.exports;
}
function nodes(tree, predicate) {
  const result = [];
  function visit(node) { if (!node || typeof node !== 'object') return; if (predicate(node)) result.push(node); React.Children.toArray(node.props?.children).forEach(visit); }
  visit(tree); return result;
}
function harness(file, name, props, mocks = {}, globals = {}) {
  const states = []; const refs = []; let cursor = 0; let refCursor = 0;
  const hooks = { ...React, useCallback: fn => fn, useContext: () => mocks.__context?.() ?? null, useState(initial) { const index = cursor++; if (!(index in states)) states[index] = typeof initial === 'function' ? initial() : initial; return [states[index], value => { states[index] = typeof value === 'function' ? value(states[index]) : value; }]; }, useRef(initial) { const index = refCursor++; return refs[index] ??= { current: initial }; } };
  const Component = load(file, { react: hooks, ...mocks }, { window: { confirm: () => true }, ...globals })[name];
  const render = () => { cursor = 0; refCursor = 0; return Component(props); };
  return { render, states, html: () => renderToStaticMarkup(render()) };
}
const contract = load('lib/communication.ts', { './api': { api() {}, jsonBody: value => ({ body: JSON.stringify(value) }) } });
const provider = (name = 'SMTP', extra = {}) => ({ provider: name, scope: 'GLOBAL', environment: 'SANDBOX', enabled: false, configured: true, status: 'PENDING_VALIDATION', revision: 1, adapterAvailable: true, config: name === 'SMTP' ? { host: 'smtp.example.test', port: '587', secure: 'false', username: 'kalend', fromName: 'Kalend', fromEmail: 'admin@example.test', replyTo: '' } : {}, lastVerifiedAt: null, lastSentAt: null, lastError: null, ...extra });
const fixture = (data, extra = {}) => ({ data, loading: false, error: '', load: async () => true, ...extra });
const resourceMock = data => ({ useCommunicationResource: () => fixture(data), ResourceState: ({ children, loading, error }) => loading ? React.createElement('p', { role: 'status' }, 'Carregando comunicação…') : error ? React.createElement('p', { role: 'alert' }, error) : children, Feedback: ({ busy, error, message }) => React.createElement('div', null, busy ? 'Processando…' : '', error, message) });
function labelInput(tree, label) { const node = nodes(tree, n => n.type === 'label' && React.Children.toArray(n.props.children)[0] === label)[0]; return nodes(node, n => ['input', 'select', 'textarea'].includes(n.type))[0]; }
const click = (tree, label) => nodes(tree, n => n.type === 'button' && n.props.children === label)[0].props.onClick();
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

test('communication API uses only confirmed global endpoints and exact bodies', async () => {
  const calls = [];
  const { communication: api } = load('lib/communication.ts', { './api': { api: async (url, init) => { calls.push([url, init?.method ?? 'GET', init?.body ? JSON.parse(init.body) : undefined]); return {}; }, jsonBody: body => ({ body: JSON.stringify(body) }) } });
  for (const name of ['providers', 'events', 'templates', 'metaTemplates', 'outbox', 'deliveries', 'failures', 'logs']) await api[name]();
  await api.patchProvider('SMTP', { config: { port: '587', secure: 'false' }, environment: 'SANDBOX', secrets: { password: 'test-only' } });
  await api.test('SMTP'); await api.sendTest('SMTP'); await api.pair();
  await api.sendTest('META', { id: '123', name: 'hello', language: 'pt_BR', parameters: [] });
  await api.saveTemplate('TRIAL_STARTED', 'EMAIL', { provider: 'SMTP', enabled: false, content: { subject: 'Olá', text: '{{nome}}' } });
  await api.syncMeta(); await api.syncMeta('cursor'); await api.createMeta('local-template-id'); await api.reprocess('delivery');
  assert.deepEqual(calls.slice(0, 8).map(call => call[0]), ['/communication/providers', '/communication/events', '/communication/templates', '/communication/meta/templates', '/communication/outbox', '/communication/deliveries', '/communication/failures', '/communication/logs']);
  assert.deepEqual(calls[10], ['/communication/providers/SMTP/send-test', 'POST', {}]);
  assert.deepEqual(calls[12][2], { template: { id: '123', name: 'hello', language: 'pt_BR', parameters: [] } });
  assert.deepEqual(calls[15][2], { after: 'cursor' });
  assert.ok(calls.every(call => call[0].startsWith('/communication/') && !call[0].includes('?')));
});
test('provider patch keeps string TLS contract, omits blank secrets and accepts Gmail SMTP', () => {
  const config = provider().config;
  const empty = contract.providerPatch('SMTP', { ...config, unexpected: 'private' }, { password: '' }, 'SANDBOX');
  assert.equal(empty.config.port, '587'); assert.equal(empty.config.secure, 'false'); assert.equal('secrets' in empty, false); assert.equal('unexpected' in empty.config, false);
  const changed = contract.providerPatch('META', { phoneNumberId: '123', businessAccountId: '456', graphVersion: 'v25.0' }, { accessToken: 'test-only', password: 'not-allowed' }, 'SANDBOX');
  assert.equal(changed.secrets.accessToken, 'test-only'); assert.equal('password' in changed.secrets, false);
  assert.doesNotThrow(() => contract.providerPatch('SMTP', { ...config, host: 'smtp.gmail.com' }, {}, 'SANDBOX'));
});
test('providers show real states, configurable Web Push and SMTP-only email management', () => {
  const { ProviderCards } = load('components/communication-providers.tsx');
  const html = renderToStaticMarkup(React.createElement(ProviderCards, { providers: [provider(), provider('META', { status: 'CONNECTED' }), provider('EVOLUTION', { status: 'FAILED' }), provider('GMAIL', { adapterAvailable: false }), provider('PUSH_PENDING', { adapterAvailable: false })], select() {} }));
  assert.match(html, /Validação pendente/); assert.match(html, /Conectado/); assert.match(html, /Falha/); assert.doesNotMatch(html, /OAuth ainda não configurado/); assert.equal((html.match(/>Configurar</g) ?? []).length, 4);
  assert.match(html, /Push Web/);
  const evolutionDev = renderToStaticMarkup(React.createElement(ProviderCards, { providers: [provider('EVOLUTION', { environment: 'DEV', status: 'CONNECTED' })] }));
  assert.match(evolutionDev, />DEV</);
  assert.doesNotMatch(evolutionDev, /Produção/);
  assert.match(contract.providerState(), /não retornado/);
});
test('Web Push always displays production without changing other provider environments', () => {
  const { ProviderCards } = load('components/communication-providers.tsx');
  for (const environment of ['SANDBOX', 'PRODUCTION']) {
    const row = provider('PUSH_PENDING', { environment, enabled: true, status: 'CONNECTED' });
    const tree = ProviderCards({ providers: [row, provider('SMTP'), provider('META'), provider('EVOLUTION')] });
    const cards = nodes(tree, node => node.type === 'section');
    const cardFor = name => cards.find(card => nodes(card, node => node.type === 'h2' && node.props.children === contract.providerNames[name]).length);
    const push = renderToStaticMarkup(cardFor('PUSH_PENDING'));
    assert.match(push, /Credencial: salva/); assert.match(push, /Habilitado/); assert.match(push, /Conectado/);
    assert.match(push, /Produção/); assert.doesNotMatch(push, /Sandbox/);
    assert.match(push, /Adapter: disponível/); assert.match(push, /Gerenciar notificações e dispositivos/);
    for (const name of ['SMTP', 'META']) {
      assert.match(renderToStaticMarkup(cardFor(name)), /Sandbox/);
    }
    assert.equal(row.environment, environment);
    const editor = harness('components/communication-providers.tsx', 'ProviderEditor', { name: 'PUSH_PENDING', initial: row, close() {} });
    assert.equal(labelInput(editor.render(), 'Ambiente'), undefined);
    assert.match(editor.html(), /Produção/); assert.doesNotMatch(editor.html(), /Sandbox/);
    assert.equal(nodes(editor.render(), node => node.type === 'button' && node.props.children === 'Testar conexão')[0].props.disabled, false);
  }
  for (const name of ['SMTP', 'META']) {
    const editor = harness('components/communication-providers.tsx', 'ProviderEditor', { name, initial: provider(name), close() {} });
    assert.equal(labelInput(editor.render(), 'Ambiente').props.value, 'SANDBOX');
    assert.match(editor.html(), /Sandbox/); assert.match(editor.html(), /Produção/);
  }
});
test('SMTP editor starts secrets empty, submits replacement once and clears after failed save', async () => {
  const calls = []; let resolve; const gate = new Promise(done => { resolve = done; });
  const row = provider();
  const h = harness('components/communication-providers.tsx', 'ProviderEditor', { name: 'SMTP', initial: row, close() {} }, { '@/lib/communication': { ...contract, communication: { patchProvider: async (name, body) => { calls.push([name, body]); await gate; throw new Error('Confira os campos informados e tente novamente.'); }, providers: async () => [row] } } });
  assert.equal(labelInput(h.render(), 'Nova senha SMTP').props.value, undefined);
  const input = { value: 'replacement-test-only' }; const domForm = { elements: { namedItem: () => input } };
  labelInput(h.render(), 'Nova senha SMTP').props.onChange({ currentTarget: { form: domForm } });
  const tree = h.render(); const form = nodes(tree, n => n.type === 'form')[0];
  form.props.onSubmit({ preventDefault() {}, currentTarget: domForm }); form.props.onSubmit({ preventDefault() {}, currentTarget: domForm });
  assert.equal(calls.length, 1); assert.equal(calls[0][1].secrets.password, 'replacement-test-only'); assert.equal(input.value, ''); assert.doesNotMatch(JSON.stringify(h.states), /replacement-test-only/);
  resolve(); await tick(); assert.equal(labelInput(h.render(), 'Nova senha SMTP').props.value, undefined); assert.match(h.html(), /Confira os campos/); assert.doesNotMatch(h.html(), /replacement-test-only/);
});
test('Web Push editor does not offer an unimplemented VAPID generation route', () => {
  const row = provider('PUSH_PENDING', { configured: false });
  const h = harness('components/communication-providers.tsx', 'ProviderEditor', { name: 'PUSH_PENDING', initial: row, close() {} });
  assert.doesNotMatch(h.html(), /Gerar e salvar VAPID/);
  assert.equal(contract.communication.generateVapid, undefined);
  assert.equal(labelInput(h.render(), 'Nova chave privada VAPID (somente escrita)').props.value, undefined);
});
test('SMTP test does not imply sent or delivered and enabling requires CONNECTED', async () => {
  const row = provider(); const calls = [];
  const h = harness('components/communication-providers.tsx', 'ProviderEditor', { name: 'SMTP', initial: row, close() {} }, { '@/lib/communication': { ...contract, communication: { test: async () => { calls.push('test'); return { connected: true, sendTested: false }; }, providers: async () => [provider('SMTP', { status: 'CONNECTED' })], sendTest: async () => ({ accepted: true, delivered: false }) } } });
  assert.equal(nodes(h.render(), n => n.type === 'button' && n.props.children === 'Habilitar canal')[0].props.disabled, true);
  click(h.render(), 'Testar conexão'); await tick(); assert.deepEqual(calls, ['test']); assert.match(h.html(), /não comprova entrega/);
  assert.equal(nodes(h.render(), n => n.type === 'button' && n.props.children === 'Habilitar canal')[0].props.disabled, false);
  click(h.render(), 'Enviar teste para mim'); await tick(); assert.match(h.html(), /Entrega não confirmada/);
});
test('Meta editor has only write-only secrets and sends approved static reference', async () => {
  const row = provider('META', { config: { phoneNumberId: '123', businessAccountId: '456', graphVersion: 'v25.0' } });
  const h = harness('components/communication-providers.tsx', 'ProviderEditor', { name: 'META', initial: row, close() {} }, { './communication-resource': resourceMock([]) });
  for (const label of ['Novo access token', 'Novo app secret', 'Novo verify token']) assert.equal(labelInput(h.render(), label).props.value, undefined);
  assert.equal(nodes(h.render(), n => n.type === 'button' && n.props.children === 'Enviar teste para mim')[0].props.disabled, true);
  const picker = nodes(h.render(), n => typeof n.type === 'function' && n.type.name === 'MetaTest')[0];
  picker.props.choose({ externalId: '789', name: 'hello', language: 'pt_BR' });
  assert.equal(nodes(h.render(), n => n.type === 'button' && n.props.children === 'Enviar teste para mim')[0].props.disabled, false);
});
test('Evolution pairs with real backend PNG only; invalid data never renders', async () => {
  for (const qr of ['data:image/png;base64,iVBORw0KGgo=', 'https://untrusted.test/qr', 'data:image/svg+xml;base64,AAAA']) {
    const h = harness('components/communication-providers.tsx', 'ProviderEditor', { name: 'EVOLUTION', initial: provider('EVOLUTION'), close() {} }, { '@/lib/communication': { ...contract, communication: { pair: async () => ({ status: 'QR_AVAILABLE', qrCode: qr }), providers: async () => [provider('EVOLUTION')] } } });
    click(h.render(), 'Parear / atualizar QR Code'); await tick(); const images = nodes(h.render(), n => n.type === 'img');
    assert.equal(images.length, qr.startsWith('data:image/png') ? 1 : 0);
    if (images.length) { assert.equal(images[0].props.src, qr); click(h.render(), 'Ocultar QR Code'); assert.equal(nodes(h.render(), n => n.type === 'img').length, 0); }
    else assert.match(h.html(), /QR Code inválido/);
  }
});
test('internal template validates event variables, persists exact text contract and escapes preview', async () => {
  const calls = [];
  const h = harness('components/communication-templates.tsx', 'InternalTemplateEditor', { event: { event: 'TRIAL_STARTED', variables: ['nome'] }, channel: 'EMAIL', providers: [provider()], saved() {} }, { '@/lib/communication': { ...contract, communication: { saveTemplate: async (...args) => { calls.push(args); return {}; } } } });
  labelInput(h.render(), 'Assunto').props.onChange({ target: { value: 'Olá {{nome}}' } });
  labelInput(h.render(), 'Conteúdo em texto').props.onChange({ target: { value: '<img src=x onerror=alert(1)> {{nome}}' } });
  assert.match(h.html(), /&lt;img/); assert.doesNotMatch(h.html(), /<img/); assert.match(h.html(), /\[nome\]/);
  await h.render().props.onSubmit({ preventDefault() {} });
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0])), ['TRIAL_STARTED', 'EMAIL', { enabled: true, content: { subject: 'Olá {{nome}}', text: '<img src=x onerror=alert(1)> {{nome}}' } }]);
  assert.match(h.html(), /Template salvo com sucesso/);
  labelInput(h.render(), 'Conteúdo em texto').props.onChange({ target: { value: '{{token}}' } }); await h.render().props.onSubmit({ preventDefault() {} }); assert.equal(calls.length, 1); assert.match(h.html(), /Use apenas as variáveis/);
});
test('Meta saves one local source with examples and pending status, without independent official content', async () => {
  const calls = [];
  const initial = { id: 'local-id', provider: 'META', enabled: false, approvalStatus: 'PENDING', content: { text: 'Olá {{nome}}, tudo bem?', name: 'hello', language: 'pt_BR', category: 'UTILITY', examples: '["Maria"]' } };
  const h = harness('components/communication-templates.tsx', 'InternalTemplateEditor', { event: { event: 'OWNER_WELCOME', variables: ['nome'] }, channel: 'WHATSAPP', providers: [provider('META')], initial, saved() {} }, { '@/lib/communication': { ...contract, communication: { saveTemplate: async (...args) => { calls.push(args); return initial; } } } });
  assert.match(h.html(), /PENDENTE/); assert.match(h.html(), /Aguardando aprovação/);
  await h.render().props.onSubmit({ preventDefault() {} });
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0][2].content)), { text: 'Olá {{nome}}, tudo bem?', name: 'hello', language: 'pt_BR', category: 'UTILITY', examples: { nome: 'Maria' } });
  assert.equal(nodes(h.render(), n => n.type === 'input' && n.props.type === 'checkbox')[0].props.disabled, true);
});
test('template activation is independent from provider availability', () => {
  const h = harness('components/communication-templates.tsx', 'InternalTemplateEditor', { event: { event: 'OWNER_WELCOME', variables: ['nome'] }, channel: 'PUSH', providers: [provider('PUSH_PENDING', { adapterAvailable: false })], saved() {} });
  const checkbox = nodes(h.render(), n => n.type === 'input' && n.props.type === 'checkbox')[0]; assert.equal(checkbox.props.disabled, false); assert.equal(checkbox.props.checked, true);
});
test('events come from API and templates handle an empty event catalog', () => {
  for (const data of [[], [{ event: 'FUTURE_BACKEND_EVENT', variables: ['nome'] }]]) {
    const h = harness('components/communication-templates.tsx', 'CommunicationEvents', {}, { './communication-resource': resourceMock(data) });
    assert.match(h.html(), data.length ? /FUTURE_BACKEND_EVENT/ : /Nenhum evento/);
  }
  const h = harness('components/communication-templates.tsx', 'CommunicationTemplates', {}, { './communication-resource': resourceMock({ events: [], templates: [], providers: [] }) }); assert.match(h.html(), /Nenhum evento/);
});
test('Meta catalog is read-only and synchronization retains cursor pagination', async () => {
  const calls = []; const templates = [{ id: 'id', externalId: '123', name: 'hello', language: 'pt_BR', category: 'UTILITY', status: 'PENDING', components: [{ type: 'BODY', text: 'Olá' }], syncedAt: null }];
  const h = harness('components/communication-meta.tsx', 'CommunicationMeta', {}, { './communication-resource': resourceMock(templates), '@/lib/communication': { ...contract, communication: { syncMeta: async after => { calls.push(after); return { synced: 1, after: after ? null : 'next-page' }; } } } });
  assert.equal(nodes(h.render(), n => n.type === 'form').length, 0);
  assert.match(h.html(), /fonte única/);
  click(h.render(), 'Sincronizar desde o início'); await tick(); click(h.render(), 'Sincronizar próxima página'); await tick();
  assert.deepEqual(calls, [undefined, 'next-page']);
});
test('reprocess confirms before execution, prevents double click and never offers UNCERTAIN retry', async () => {
  const row = { id: 'id', status: 'RETRY', attempts: 1 }; let confirm = false; let calls = 0; let refreshes = 0; let done;
  const h = harness('components/communication-records.tsx', 'ReprocessAction', { row, refreshed: async () => { refreshes++; } }, { '@/lib/communication': { ...contract, communication: { reprocess: async () => { calls++; await new Promise(resolve => { done = resolve; }); return { queued: true }; } } } }, { window: { confirm: () => confirm } });
  click(h.render(), 'Reprocessar'); assert.equal(calls, 0); confirm = true;
  click(h.render(), 'Reprocessar'); click(h.render(), 'Reprocessar'); assert.equal(calls, 1); done(); await tick(); assert.equal(refreshes, 1); assert.match(h.html(), /Nova tentativa solicitada/);
  for (const status of ['UNCERTAIN', 'FAILED', 'ACCEPTED', 'DELIVERED']) assert.equal(contract.canReprocess({ ...row, status }), false);
  assert.equal(contract.canReprocess({ ...row, attempts: 5 }), false);
});
test('outbox, deliveries, failures and logs render empty and real records without sensitive payloads', () => {
  const cases = [
    ['CommunicationOutbox', {}, { id: 'outbox', event: 'TRIAL_STARTED', expandedAt: null, lastError: null, createdAt: null, variables: { secret: 'hidden-value' }, businessKey: 'hidden-value' }, /Período de teste iniciado/],
    ['CommunicationDeliveries', {}, { id: 'id', outboxId: 'outbox', channel: 'WHATSAPP', provider: 'EVOLUTION', environment: 'SANDBOX', status: 'ACCEPTED', attempts: 1, recipientMasked: '+55***99', createdAt: null, nextAttemptAt: null, lastError: null, payloadEncrypted: 'hidden-value' }, /Aceito pelo provedor/],
    ['CommunicationDeliveries', { failures: true }, { id: 'id', outboxId: 'outbox', channel: 'EMAIL', provider: 'SMTP', environment: 'SANDBOX', status: 'UNCERTAIN', attempts: 1, recipientMasked: 'o***@example.test', createdAt: null, lastError: 'WORKER_INTERRUPTED', payloadEncrypted: 'hidden-value' }, /Resultado incerto/],
    ['CommunicationLogs', {}, { id: 'log', action: 'PROVIDER_TEST_SMTP', code: 'CONNECTION_FAILED', attempt: 1, createdAt: null, actorId: 'hidden-value' }, /CONNECTION_FAILED/],
  ];
  for (const [name, props, row, expected] of cases) {
    const h = harness('components/communication-records.tsx', name, props, { './communication-resource': resourceMock([row]) }); assert.match(h.html(), expected); assert.doesNotMatch(h.html(), /hidden-value/); assert.match(h.html(), /role="region"/);
    const empty = harness('components/communication-records.tsx', name, props, { './communication-resource': resourceMock([]) }); assert.match(empty.html(), /Nenhum/);
  }
});
test('shared communication resource handles loading, error, cancellation and retry', async () => {
  let state; const effects = []; let fail = false; const calls = [];
  const loader = async signal => { calls.push(signal); if (fail) throw new Error('Serviço indisponível.'); return ['global']; };
  function Probe() { state = mod.useCommunicationResource(loader); return null; }
  const states = []; const refs = []; let cursor = 0; let refCursor = 0;
  const mod = load('components/communication-resource.tsx', { react: { ...React, useCallback: fn => fn, useEffect: fn => effects.push(fn), useRef: value => refs[refCursor++] ??= { current: value }, useState(value) { const i = cursor++; if (!(i in states)) states[i] = value; return [states[i], next => { states[i] = next; }]; } } });
  const render = () => { cursor = 0; refCursor = 0; Probe(); };
  render(); assert.equal(state.loading, true); const clean = effects[0](); await tick(); render(); assert.equal(state.data[0], 'global'); assert.equal(state.loading, false);
  fail = true; await state.load(); render(); assert.match(state.error, /Serviço indisponível/); assert.equal(state.data, null);
  fail = false; await state.load(); render(); assert.equal(state.error, ''); assert.equal(state.data[0], 'global'); clean(); assert.equal(calls.at(-1).aborted, true);
  const loadingHtml = renderToStaticMarkup(React.createElement(mod.ResourceState, { loading: true, error: '', retry() {} }, 'private')); assert.match(loadingHtml, /Carregando/); assert.doesNotMatch(loadingHtml, /private/);
  const errorHtml = renderToStaticMarkup(React.createElement(mod.ResourceState, { loading: false, error: 'Falha de rede.', retry() {} }, 'private')); assert.match(errorHtml, /role="alert"/); assert.match(errorHtml, /Tentar novamente/); assert.doesNotMatch(errorHtml, /private/);
});
test('communication route never mounts or loads its sections for non-Super Admin', () => {
  let mounted = 0;
  const child = () => { mounted++; return React.createElement('p', null, 'GLOBAL CONTENT'); };
  for (const state of [{ profile: null, loading: true }, { profile: null, loading: false }, { profile: { systemRole: 'USER' }, loading: false }, { profile: { systemRole: 'SUPER_ADMIN' }, loading: false }]) {
    const h = harness('components/communication-page.tsx', 'CommunicationContent', {}, { '@/components/auth-provider': { useAuth: () => state }, '@/components/admin-section': { AdminSection: ({ children }) => children }, '@/components/communication-templates': { CommunicationTemplates: child } });
    const html = h.html(); assert.equal(html.includes('GLOBAL CONTENT'), state.profile?.systemRole === 'SUPER_ADMIN');
  }
  assert.equal(mounted, 1);
});
test('communication overview counts only returned samples and independent API failures stay visible', () => {
  const resource = { ...resourceMock([]), useCommunicationResource: loader => loader === contract.communication.providers ? fixture([provider(), provider('META', { status: 'CONNECTED' })]) : loader === contract.communication.outbox ? fixture([{ expandedAt: null }]) : loader === contract.communication.deliveries ? fixture([{ status: 'ACCEPTED' }, { status: 'RETRY' }]) : fixture(null, { error: 'Serviço indisponível.' }) };
  const h = harness('components/communication-overview.tsx', 'CommunicationOverview', {}, { '@/lib/communication': contract, './communication-resource': resource });
  const html = h.html(); assert.match(html, /não totais da plataforma/); assert.match(html, /2 entregas retornadas; 1/); assert.match(html, /Serviço indisponível/);
});
test('communication security and mobile layout: no secret persistence, unsafe HTML or unrestricted images', () => {
  const files = [...fs.readdirSync('components').filter(name => name.startsWith('communication-')).map(name => `components/${name}`), 'lib/communication.ts', 'app/super-admin/comunicacao/page.tsx'];
  const source = files.map(file => fs.readFileSync(file, 'utf8')).join('\n');
  assert.doesNotMatch(source, /localStorage|sessionStorage|console\.|dangerouslySetInnerHTML|iframe|tenantApi|\/webhooks\/communication/);
  assert.doesNotMatch(source, /\[secrets, setSecrets\]|value=\{secrets/); assert.match(source, /input\.value = ""/); assert.match(source, /useCommunicationPending/);
  const css = fs.readFileSync('app/globals.css', 'utf8'); assert.match(css, /@media \(max-width: 760px\).*communication-form-grid \{ grid-template-columns: 1fr/); assert.match(css, /communication-page \.commercial-table-wrap \{ max-width: 100%/);
});

test('communication HTTP and network errors reuse sanitized API messages without leaking response details', async () => {
  for (const status of [401, 403, 404, 409, 422, 429, 500, 503, 0]) {
    const client = load('lib/api.ts', {}, {
      fetch: async () => { if (!status) throw new Error('private-token'); return new Response(JSON.stringify({ message: 'private-token' }), { status }); },
      navigator: { locks: { request: async (_name, options, work) => (work || options)() } },
    });
    await assert.rejects(client.api('/communication/providers'), error => error.status === status && !error.message.includes('private-token'));
  }
});
test('navigation stays blocked while mutation is pending and asks before discarding drafts', () => {
  let allowed = false; let confirmations = 0;
  const auth = { useAuth: () => ({ loading: false, profile: { systemRole: 'SUPER_ADMIN' } }) };
  const mocks = { '@/components/auth-provider': auth, '@/components/admin-section': { AdminSection: ({ children }) => children }, '@/components/communication-operations': { CommunicationOperations: ({ children }) => children, useCommunicationPending: () => true } };
  const busy = harness('components/communication-page.tsx', 'CommunicationContent', {}, mocks);
  const buttons = nodes(busy.render(), node => node.type === 'button'); assert.ok(buttons.every(button => button.props.disabled));
  click(busy.render(), 'Fila / Outbox'); assert.equal(busy.states[0], 'templates');
  const h = harness('components/communication-page.tsx', 'CommunicationContent', {}, { ...mocks, '@/components/communication-operations': { ...mocks['@/components/communication-operations'], useCommunicationPending: () => false } }, { window: { confirm: () => { confirmations++; return allowed; } } });
  nodes(h.render(), node => node.type === 'section')[0].props.onChangeCapture({ target: { closest: () => ({}) } });
  click(h.render(), 'Fila / Outbox'); assert.equal(h.states[0], 'templates'); allowed = true; click(h.render(), 'Fila / Outbox'); assert.equal(h.states[0], 'outbox'); assert.equal(confirmations, 2);
});

test('Evolution already-connected response requires no QR and never marks delivery or provider validated', async () => {
  const h = harness('components/communication-providers.tsx', 'ProviderEditor', { name: 'EVOLUTION', initial: provider('EVOLUTION'), close() {} }, { '@/lib/communication': { ...contract, communication: { pair: async () => ({ status: 'CONNECTED', qrCode: null }), providers: async () => [provider('EVOLUTION')] } } });
  click(h.render(), 'Parear / atualizar QR Code'); await tick();
  assert.equal(nodes(h.render(), node => node.type === 'img').length, 0);
  assert.match(h.html(), /instância já está conectada/); assert.match(h.html(), /Validação pendente/); assert.doesNotMatch(h.html(), /QR Code inválido|Cannot read|Entregue/);
  assert.equal(contract.safeQr(undefined), null);
});
test('all provider secrets stay out of React state and clear before the asynchronous request', async () => {
  for (const name of ['SMTP', 'META']) {
    const row = provider(name); const calls = [];
    const fields = Object.fromEntries(contract.secretFields[name].map(([key]) => [key, { value: `private-test-${key}` }]));
    const domForm = { elements: { namedItem: key => fields[key] } };
    const h = harness('components/communication-providers.tsx', 'ProviderEditor', { name, initial: row, close() {} }, { './communication-resource': resourceMock([]), '@/lib/communication': { ...contract, communication: { providers: async () => [row], patchProvider: async (_name, body) => { calls.push(body); assert.ok(Object.values(fields).every(input => input.value === '')); return row; } } } });
    const [key, label] = contract.secretFields[name][0];
    const element = labelInput(h.render(), label); assert.equal(element.props.value, undefined); assert.equal(element.props.defaultValue, undefined);
    element.props.onChange({ currentTarget: { form: domForm } });
    assert.doesNotMatch(JSON.stringify(h.states), /private-test-/);
    nodes(h.render(), node => node.type === 'form')[0].props.onSubmit({ preventDefault() {}, currentTarget: domForm }); await tick();
    assert.equal(calls[0].secrets[key], `private-test-${key}`); assert.doesNotMatch(JSON.stringify(h.states), /private-test-/); assert.doesNotMatch(h.html(), /private-test-/);
  }
});
test('Meta uncertain submission blocks repeat and persisted state survives editor remount', async () => {
  let creates = 0;
  const initial = { id: 'local-id', provider: 'META', enabled: false, approvalStatus: 'PENDING', content: { text: 'Olá', name: 'hello', language: 'pt_BR', category: 'UTILITY', examples: '[]' } };
  const mocks = { '@/lib/communication': { ...contract, communication: { createMeta: async id => { assert.equal(id, 'local-id'); creates++; throw new Error('Resultado incerto.'); } } } };
  const props = { event: { event: 'OWNER_WELCOME', variables: ['nome'] }, channel: 'WHATSAPP', providers: [provider('META')], initial, saved() {} };
  let h = harness('components/communication-templates.tsx', 'InternalTemplateEditor', props, mocks);
  click(h.render(), 'Enviar conteúdo salvo para aprovação'); await tick();
  assert.equal(creates, 1); assert.match(h.html(), /Resultado incerto/);
  assert.equal(nodes(h.render(), n => n.type === 'button' && n.props.children === 'Enviar conteúdo salvo para aprovação')[0].props.disabled, true);
  h = harness('components/communication-templates.tsx', 'InternalTemplateEditor', { ...props, initial: { ...initial, metaSubmissionState: 'UNCERTAIN' } }, mocks);
  assert.equal(nodes(h.render(), n => n.type === 'button' && n.props.children === 'Enviar conteúdo salvo para aprovação')[0].props.disabled, true);
});
test('Push editor persists only the supported title and body fields', async () => {
  const calls = [];
  const h = harness('components/communication-templates.tsx', 'InternalTemplateEditor', { event: { event: 'OWNER_WELCOME', variables: ['nome'] }, channel: 'PUSH', providers: [provider('PUSH_PENDING')], saved() {} }, { '@/lib/communication': { ...contract, communication: { saveTemplate: async (...args) => { calls.push(args); return {}; } } } });
  for (const [label, value] of [['Título', 'Atualização'], ['Mensagem', 'Olá {{nome}}']]) labelInput(h.render(), label).props.onChange({ target: { value } });
  await h.render().props.onSubmit({ preventDefault() {} });
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0][2].content)), { title: 'Atualização', text: 'Olá {{nome}}' });
  assert.match(h.html(), /Atualização/); assert.match(h.html(), /Olá \[nome\]/);
});
test('template variable buttons use friendly event-supported labels and copy exact placeholders', async () => {
  const copied = [];
  const h = harness('components/communication-templates.tsx', 'InternalTemplateEditor', { event: { event: 'TRIAL_STARTED', variables: ['nome', 'empresa', 'plano', 'dias_trial', 'vencimento'] }, channel: 'EMAIL', providers: [provider()], saved() {} }, {}, { navigator: { clipboard: { writeText: async value => copied.push(value) } } });
  const name = nodes(h.render(), node => node.type === 'button' && node.props['aria-label'] === 'Copiar variável Nome')[0];
  assert.equal(name.props.title, 'Copiar {{nome}}');
  await name.props.onClick(); await tick();
  assert.deepEqual(copied, ['{{nome}}']);
  assert.match(h.html(), /\{\{nome\}\} copiado/);
  for (const label of ['Empresa', 'Plano', 'Dias do teste', 'Vencimento']) assert.ok(nodes(h.render(), node => node.type === 'button' && node.props.children === label).length);
  assert.equal(nodes(h.render(), node => node.type === 'button' && node.props.children === 'Valor').length, 0);
  const payment = harness('components/communication-templates.tsx', 'InternalTemplateEditor', { event: { event: 'PAYMENT_APPROVED', variables: ['nome', 'empresa', 'valor'] }, channel: 'PUSH', providers: [provider('PUSH_PENDING')], saved() {} });
  assert.equal(nodes(payment.render(), node => node.type === 'button' && node.props.children === 'Valor').length, 1);
  assert.equal(nodes(payment.render(), node => node.type === 'button' && node.props.children === 'Plano').length, 0);
  const password = harness('components/communication-templates.tsx', 'InternalTemplateEditor', { event: { event: 'SECURITY_PASSWORD_CHANGED', variables: ['nome'] }, channel: 'WHATSAPP', providers: [provider('EVOLUTION')], saved() {} });
  assert.deepEqual(nodes(password.render(), node => node.type === 'button' && node.props['aria-label']?.startsWith('Copiar variável')).map(node => node.props.children), ['Nome']);
});
test('variable copy uses a document fallback and shows a visible error when both clipboard paths fail', async () => {
  let copiedText = '';
  const document = {
    body: { appendChild(field) { copiedText = field.value; } },
    createElement() { return { value: '', style: {}, setAttribute() {}, select() {}, remove() {} }; },
    execCommand(command) { return command === 'copy'; },
  };
  let h = harness('components/communication-templates.tsx', 'InternalTemplateEditor', { event: { event: 'OWNER_WELCOME', variables: ['empresa'] }, channel: 'WHATSAPP', providers: [provider('EVOLUTION')], saved() {} }, {}, { navigator: {}, document });
  await nodes(h.render(), node => node.type === 'button' && node.props['aria-label'] === 'Copiar variável Empresa')[0].props.onClick();
  assert.equal(copiedText, '{{empresa}}'); assert.match(h.html(), /\{\{empresa\}\} copiado/);
  h = harness('components/communication-templates.tsx', 'InternalTemplateEditor', { event: { event: 'OWNER_WELCOME', variables: ['nome'] }, channel: 'EMAIL', providers: [provider()], saved() {} }, {}, { navigator: { clipboard: { writeText: async () => { throw new Error('denied'); } } } });
  await nodes(h.render(), node => node.type === 'button' && node.props['aria-label'] === 'Copiar variável Nome')[0].props.onClick();
  await tick();
  assert.match(h.html(), /Não foi possível copiar a variável/);
});
test('failed template save never reports success', async () => {
  const h = harness('components/communication-templates.tsx', 'InternalTemplateEditor', { event: { event: 'OWNER_WELCOME', variables: ['nome'] }, channel: 'EMAIL', providers: [provider()], saved() {} }, { '@/lib/communication': { ...contract, communication: { saveTemplate: async () => { throw new Error('Save failed safely'); } } } });
  await h.render().props.onSubmit({ preventDefault() {} });
  assert.match(h.html(), /Save failed safely/); assert.doesNotMatch(h.html(), /Template salvo com sucesso/);
});
test('resource retry inside a form is explicitly a non-submit button', () => {
  const { ResourceState } = load('components/communication-resource.tsx'); let retries = 0;
  const tree = ResourceState({ loading: false, error: 'Serviço indisponível.', retry: () => { retries++; }, children: null });
  const button = nodes(tree, node => node.type === 'button')[0]; assert.equal(button.props.type, 'button'); button.props.onClick(); assert.equal(retries, 1);
});
const backendRoot = path.resolve(process.env.KALEND_API_SOURCE_ROOT || '../kalend-api/src');
test('frontend provider/template payloads execute the real local backend validators, including optional replyTo', { skip: !fs.existsSync(path.join(backendRoot, 'communication/configuration.ts')) }, () => {
  // Mock only DI/network infrastructure: actual configuration, template and common validators execute.
  const decorator = () => () => {};
  const nest = { BadRequestException: Error, ConflictException: Error, ServiceUnavailableException: Error, Inject: decorator, Injectable: decorator };
  const mocks = { 'web-push': {}, '@nestjs/common': nest, '../prisma/prisma.service.js': {}, '../billing/secret-vault.js': {}, './transports.js': {}, './push.js': { validateVapid() { throw new Error('Push outside this SMTP/Meta fixture'); } }, './network.js': { allowedHost() {} } };
  const globals = { process: { env: { COMMUNICATION_META_GRAPH_VERSION: 'v25.0' } } };
  const backendConfig = load(path.join(backendRoot, 'communication/configuration.ts'), mocks, globals);
  const backendContracts = load(path.join(backendRoot, 'communication/contracts.ts'), mocks, globals);
  const configs = { SMTP: { ...provider().config, replyTo: '' }, META: { phoneNumberId: '123', businessAccountId: '456', graphVersion: 'v25.0' } };
  for (const name of Object.keys(configs)) {
    const body = contract.providerPatch(name, configs[name], {}, 'SANDBOX');
    assert.doesNotThrow(() => backendConfig.validateConfig(name, body.config));
    if (name === 'SMTP') { assert.equal('replyTo' in body.config, false); assert.doesNotThrow(() => backendConfig.validateConfig(name, { ...body.config, replyTo: '' })); }
  }
  assert.doesNotThrow(() => backendConfig.validateConfig('SMTP', contract.providerPatch('SMTP', { ...configs.SMTP, replyTo: 'support@example.test' }, {}, 'SANDBOX').config));
  const events = backendContracts.EVENTS.map(event => ({ event, variables: backendContracts.variablesFor(event) }));
  for (const event of events) {
    const text = event.variables.map(key => `{{${key}}}`).join(' ');
    assert.doesNotThrow(() => backendContracts.templateContent({ subject: 'Kalend', text }, 'EMAIL', event.event, 'SMTP'));
    assert.doesNotThrow(() => backendContracts.templateContent({ id: '123', name: 'hello', language: 'pt_BR', parameters: event.variables }, 'WHATSAPP', event.event, 'META'));
  }
});
test('real Evolution transport response variants are consumed by the frontend pairing handler', { skip: !fs.existsSync(path.join(backendRoot, 'communication/transports.ts')) }, async () => {
  let remote;
  const mocks = { '@nestjs/common': { Injectable: () => () => {}, Inject: () => () => {}, BadRequestException: Error, HttpException: class extends Error { getStatus() { return 500; } } }, './gmail.js': { GmailTransport: class {} }, './push.js': { GlobalPush: class {} }, nodemailer: {}, './meta.js': { MetaTransport: class {} }, './evolution.js': { EvolutionService: class {}, GLOBAL_EVOLUTION: { scope: 'GLOBAL' } }, './network.js': { allowedHost() {}, jsonRequest: async () => remote }, './evolution-client.js': { EvolutionClient: class { async connectInstance() { return remote; } }, record: value => value ?? {}, evolutionQr: value => contract.safeQr(value), EvolutionFailure: class extends Error {} } };
  const backend = load(path.join(backendRoot, 'communication/transports.ts'), mocks);
  for (const value of [{ instance: { state: 'open' } }, { qrcode: { base64: 'data:image/png;base64,iVBORw0KGgo=' } }]) {
    remote = value;
    const transport = new backend.EvolutionTransport({ prepare: async () => value.instance?.state === 'open' ? { status: 'CONNECTED' } : { status: 'QR_AVAILABLE', qrCode: value.qrcode.base64 } });
    const result = await transport.pair({ baseUrl: 'https://evo.example.test', instance: 'kalend' }, { apiKey: 'test-only' });
    const h = harness('components/communication-providers.tsx', 'ProviderEditor', { name: 'EVOLUTION', initial: provider('EVOLUTION'), close() {} }, { '@/lib/communication': { ...contract, communication: { pair: async () => result, providers: async () => [provider('EVOLUTION')] } } });
    click(h.render(), 'Parear / atualizar QR Code'); await tick();
    assert.equal(nodes(h.render(), node => node.type === 'img').length, result.status === 'CONNECTED' ? 0 : 1); assert.doesNotMatch(h.html(), /QR Code inválido|Cannot read/);
  }
});

test('global Evolution UI contains no credential or instance editor', () => {
  const h = harness('components/communication-providers.tsx', 'ProviderEditor', { name: 'EVOLUTION', initial: provider('EVOLUTION'), close() {} });
  assert.equal(nodes(h.render(), n => n.type === 'input').length, 0);
  assert.doesNotMatch(h.html(), /Nova API key|URL base HTTPS|Salvar configuração/);
  assert.match(h.html(), /Configurações da empresa/);
});

test('communication navigation contains exactly the five operational sections', () => {
  const h = harness('components/communication-page.tsx', 'CommunicationContent', {}, { '@/components/auth-provider': { useAuth: () => ({ profile: { systemRole: 'SUPER_ADMIN' } }) } });
  assert.deepEqual(nodes(h.render(), n => n.type === 'button').map(n => n.props.children), ['Templates internos', 'Fila / Outbox', 'Entregas', 'Falhas', 'Logs']);
});
test('every backend event has a Portuguese label and template submits channel without physical provider', () => {
  const backend = fs.readFileSync(path.join(backendRoot, 'communication/contracts.ts'), 'utf8').split('] as const;')[0];
  const events = [...backend.matchAll(/'([A-Z_]+)'/g)].map(m => m[1]);
  for (const event of events) { assert.ok(contract.eventLabels[event]); assert.notEqual(contract.eventLabel(event), event); }
  const h = harness('components/communication-templates.tsx', 'InternalTemplateEditor', { event: { event: 'OWNER_WELCOME', variables: [] }, channel: 'EMAIL', providers: [provider()], saved() {} });
  assert.match(h.html(), /Boas-vindas ao proprietário/);
  assert.equal(labelInput(h.render(), 'Provedor'), undefined);
  assert.doesNotMatch(h.html(), /Gmail · Em breve/);
});

test('GLOBAL WhatsApp test passes only the optional number and shows safe authentication errors', async () => {
  const calls = [];
  const { communication: client } = load('lib/communication.ts', { './api': { api: async (url, init) => { calls.push([url, JSON.parse(init.body)]); return { accepted: true }; }, jsonBody: body => ({ body: JSON.stringify(body) }) } });
  await client.sendTest('EVOLUTION', undefined, '+5511999999999');
  assert.deepEqual(calls, [['/communication/providers/EVOLUTION/send-test', { number: '+5511999999999' }]]);
  const { ApiError } = load('lib/api.ts');
  assert.match(new ApiError(503, undefined, 'EVOLUTION_AUTH_FAILED').message, /autenticação da Evolution/);
});
