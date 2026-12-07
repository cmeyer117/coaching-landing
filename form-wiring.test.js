// Run with: node form-wiring.test.js
// Runs each page's own inline script against the REAL vendored Supabase client, with only the network faked.
// form-recovery.test.js fakes the client itself; a fake that fails differently from the real library is how the
// "outcome unknown" branch went unreachable until 2026-12-03. Nothing here contacts the database.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const library = fs.readFileSync(path.join(__dirname, 'vendor', 'supabase-js-2.118.0.js'), 'utf8');

async function submit(file, buttonId, values, network, overrides = {}) {
  const html = fs.readFileSync(path.join(__dirname, file), 'utf8');
  const inline = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>'));
  const els = {};
  const el = (id) => (els[id] ||= {
    value: values[id] ?? '', textContent: '', className: '', disabled: false, style: { setProperty() {} },
    shown: false, classList: { add: () => { els[id].shown = true; }, remove: () => { els[id].shown = false; } },
    addEventListener(type, fn) { this['on' + type] = fn; },
  });
  const requests = [];
  const sandbox = {
    console: { error() {}, assert() {}, log() {} }, setTimeout, clearTimeout, setInterval, clearInterval,
    Headers, URL, URLSearchParams, AbortController, AbortSignal, Date, JSON, Math, Object,
    WebSocket: function FakeWebSocket() {}, navigator: {},
    fetch: async (url, options) => { requests.push({ url: String(url), options }); return network(); },
    document: { getElementById: el, documentElement: { scrollHeight: 0 } },
    localStorage: { getItem: () => null, setItem() {} },
    location: { search: '', pathname: '/' + file, href: file },
    matchMedia: () => ({ matches: true }), addEventListener() {}, requestAnimationFrame() {}, innerHeight: 0, scrollY: 0,
    ApplyGuard: require('./apply-guard.js'),
    ...overrides,
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(library, sandbox);
  assert.equal(typeof sandbox.supabase.createClient, 'function', 'the vendored file defines window.supabase');
  vm.runInContext(inline, sandbox);
  // The apply form refuses a submit in the first 3 s after load; move its clock, not the test's.
  const realNow = Date.now;
  Date.now = () => realNow() + 10000;
  try { await el(buttonId).onclick(); } finally { Date.now = realNow; }
  return { requests, el, href: sandbox.location.href };
}

const stored = () => ({ ok: true, status: 201, statusText: 'Created', headers: new Headers(), text: async () => '' });
const apply = { fName: 'Fixture', fEmail: 'fixture@example.test', fStage: 'beginner', fGoal: 'cut', fMessage: 'hello' };
const macros = { mSex: 'male', mAge: '25', mWeight: '180', mHeightFt: '5', mHeightIn: '10', mActivity: '3', mGoal: 'cut', mEmail: 'fixture@example.test' };

(async () => {
  // Apply form: one bounded POST to the coaching project's coaching_inquiries, then the thanks page.
  const a = await submit('index.html', 'applySubmitBtn', apply, stored);
  assert.equal(a.requests.length, 1);
  assert.match(a.requests[0].url, /^https:\/\/bygkogytbxinubsnkwje\.supabase\.co\/rest\/v1\/coaching_inquiries/);
  assert.equal(a.requests[0].options.method, 'POST');
  assert.ok(a.requests[0].options.signal instanceof AbortSignal, 'the request carries a time limit');
  assert.equal(JSON.parse(a.requests[0].options.body).email, 'fixture@example.test');
  assert.equal(a.el('applyStatus').textContent, '');
  assert.equal(a.href, 'thanks.html', 'a stored application goes to the thanks page');

  // Macro calculator: one bounded POST to macro_leads in the coaching project, then the results show.
  const m = await submit('macros.html', 'mSubmitBtn', macros, stored);
  assert.equal(m.requests.length, 1);
  assert.match(m.requests[0].url, /^https:\/\/bygkogytbxinubsnkwje\.supabase\.co\/rest\/v1\/macro_leads/);
  assert.ok(m.requests[0].options.signal instanceof AbortSignal, 'the request carries a time limit');
  assert.equal(m.el('mResults').shown, true, 'results show after a stored lead');
  assert.equal(m.el('mResCalories').textContent, 2242);

  // The real client, with the network failing: both pages report an unknown outcome and unlock the button.
  const down = async () => { throw new TypeError('Failed to fetch'); };
  for (const [file, buttonId, statusId, values] of [['index.html', 'applySubmitBtn', 'applyStatus', apply], ['macros.html', 'mSubmitBtn', 'mStatus', macros]]) {
    const r = await submit(file, buttonId, values, down);
    assert.match(r.el(statusId).textContent, /unknown|confirm/i, file + ': a failed network call is an unknown outcome');
    assert.equal(r.el(buttonId).disabled, false);
    assert.equal(r.requests.length, 1, 'no automatic retry');
  }
  // A browser without AbortSignal.timeout (Safari before 16) must still send the request, just without the limit.
  for (const [file, buttonId, values] of [['index.html', 'applySubmitBtn', apply], ['macros.html', 'mSubmitBtn', macros]]) {
    const old = await submit(file, buttonId, values, stored, { AbortSignal: function AbortSignalWithoutTimeout() {} });
    assert.equal(old.requests.length, 1, file + ': the form still submits where AbortSignal.timeout is missing');
  }
  console.log('PASS both forms send one bounded request through the real client and report a lost response as unknown');
})().catch(error => { console.error(error); process.exitCode = 1; });
