/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const loader = require('./helpers/load-ts.cjs');
function locks() {
  let readers = 0, writer = false;
  return { request: async (_name, opts, work) => {
    if (opts.mode === 'shared') { assert.equal(writer, false); readers++; try { return await work({}); } finally { readers--; } }
    if (writer || readers) return work(null);
    writer = true; try { return await work({}); } finally { writer = false; }
  } };
}
test('write is counted through response, concurrent writes block updates, GET does not block', async () => {
  const guard = loader({}, { navigator: { locks: locks() } })('lib/pwa-update.ts');
  let finish, finishRead;
  const read = guard.withPendingMutation('GET', () => new Promise(resolve => { finishRead = resolve; }));
  await guard.withSafeUpdate(async () => {});
  const first = guard.withPendingMutation('POST', () => new Promise(resolve => { finish = resolve; }));
  assert.equal(guard.pendingMutations(), 1);
  await guard.withPendingMutation('PATCH', async () => assert.equal(guard.pendingMutations(), 2));
  await assert.rejects(guard.withSafeUpdate(async () => assert.fail('must not update')), guard.UpdateBusyError);
  finish('ok'); assert.equal(await first, 'ok'); assert.equal(guard.pendingMutations(), 0);
  await guard.withSafeUpdate(async () => {}); finishRead(); await read;
});
test('other-tab shared lock blocks immediate update and exceptions release pending count', async () => {
  const manager = locks();
  const guard = loader({}, { navigator: { locks: manager } })('lib/pwa-update.ts');
  let done;
  const foreignWrite = manager.request('kalend-pwa-write', { mode: 'shared' }, () => new Promise(resolve => { done = resolve; }));
  await assert.rejects(guard.withSafeUpdate(async () => assert.fail()), guard.UpdateBusyError);
  done(); await foreignWrite;
  await assert.rejects(guard.withPendingMutation('DELETE', async () => { throw Error('network'); }), /network/);
  assert.equal(guard.pendingMutations(), 0);
  await guard.withSafeUpdate(async () => {});
});
test('unsupported coordination does not prevent writes but refuses automatic update', async () => {
  const guard = loader({}, { navigator: {} })('lib/pwa-update.ts');
  assert.equal(await guard.withPendingMutation('POST', async () => 3), 3);
  await assert.rejects(guard.withSafeUpdate(async () => assert.fail()), guard.UpdateBusyError);
});
test('edited field tracking handles reset/removal and stores no input values', () => {
  const dom = new JSDOM('<form><input type="password"><textarea></textarea></form>');
  const { document, Element, Event } = dom.window;
  const guard = loader({}, { Element })('lib/pwa-update.ts').watchEditedFields(document);
  const input = document.querySelector('input'); input.value = 'sensitive'; input.dispatchEvent(new Event('input', { bubbles: true }));
  assert.equal(guard.hasEdits(), true);
  document.querySelector('form').reset(); assert.equal(guard.hasEdits(), false);
  const text = document.querySelector('textarea'); text.dispatchEvent(new Event('change', { bubbles: true }));
  assert.equal(guard.hasEdits(), true); text.remove(); assert.equal(guard.hasEdits(), false);
  input.dispatchEvent(new Event('input', { bubbles: true })); guard.dispose(); assert.equal(guard.hasEdits(), false);
  dom.window.close();
});
test('real API wrapper retains coordination through response and releases invalid-path errors', async () => {
  let complete;
  const load = loader({}, {
    navigator: { locks: locks() },
    fetch: () => new Promise(resolve => { complete = resolve; }),
  });
  const client = load('lib/api.ts'), guard = load('lib/pwa-update.ts');
  const saving = client.apiFetch('/operations/test', { method: 'POST' });
  assert.equal(guard.pendingMutations(), 1);
  await assert.rejects(guard.withSafeUpdate(async () => assert.fail()), guard.UpdateBusyError);
  complete({ ok: true, status: 201 }); await saving;
  assert.equal(guard.pendingMutations(), 0);
  await assert.rejects(client.apiFetch('//bad', { method: 'POST' }), /Invalid API path/);
  assert.equal(guard.pendingMutations(), 0);
});
test('context selector fields are ignored while edits in operational forms remain tracked',()=>{
 const dom=new JSDOM('<section id="selector"><select><option>A</option><option>B</option></select></section><form><input></form>');
 const {document,Element,Event}=dom.window;
 const guard=loader({},{Element})('lib/pwa-update.ts').watchEditedFields(document,document.getElementById('selector'));
 document.querySelector('select').dispatchEvent(new Event('change',{bubbles:true}));assert.equal(guard.hasEdits(),false);
 document.querySelector('input').dispatchEvent(new Event('input',{bubbles:true}));assert.equal(guard.hasEdits(),true);
 document.querySelector('form').reset();assert.equal(guard.hasEdits(),false);guard.dispose();dom.window.close();
});
