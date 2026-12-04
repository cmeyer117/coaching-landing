const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Runs the page's own submit callback with a synthetic insert; never contacts the database.
async function submit(file, buttonId, statusId, insert) {
  const source = fs.readFileSync(path.join(__dirname, file), 'utf8');
  const match = source.match(new RegExp("document\\.getElementById\\('" + buttonId + "'\\)\\.addEventListener\\('click', async \\(\\) => \\{([\\s\\S]*?)\\n  \\}\\);"));
  assert.ok(match, 'actual callback exists');
  const values = { fName: 'Fixture', fEmail: 'fixture@example.test', fStage: 'beginner', fGoal: 'muscle', fMessage: '', fHpCheck: '', mSex: 'male', mAge: '25', mWeight: '180', mHeightFt: '5', mHeightIn: '10', mActivity: '3', mGoal: 'cut', mEmail: 'fixture@example.test' };
  const nodes = new Map();
  const get = id => {
    if (!nodes.has(id)) nodes.set(id, { value: values[id] ?? '', disabled: false, textContent: '', classList: { remove() {}, add() { throw new Error('must not acknowledge failed save'); } } });
    return nodes.get(id);
  };
  let writes = 0;
  const window = { location: { href: 'fixture' }, ApplyGuard: { honeypotTripped: () => false, tooFast: () => false, clampAttribution: () => ({}) } };
  const callback = vm.runInNewContext('(async () => {' + match[1] + '\n})', {
    document: { getElementById: get }, window, console: { error() {} },
    supa: { from: () => ({ insert: async (row) => { writes++; return insert(row); } }) },
    isValidEmail: () => true, readAttribution: () => ({}), pageLoadedAt: 0,
    calculateMacros: () => ({ calories: 2242, proteinG: 180, fatG: 62, carbG: 240 }),
  });
  let rejected = false;
  try { await callback(); } catch { rejected = true; }
  return { rejected, button: get(buttonId), status: get(statusId).textContent, href: window.location.href, writes };
}

(async () => {
  for (const [file, buttonId, statusId] of [['index.html', 'applySubmitBtn', 'applyStatus'], ['macros.html', 'mSubmitBtn', 'mStatus']]) {
    // A rejected insert (not what the real client does on a lost response, but it must still be handled).
    const thrown = await submit(file, buttonId, statusId, async () => { throw new Error('synthetic lost response'); });
    assert.equal(thrown.rejected, false, file + ' must handle rejected save');
    assert.equal(thrown.button.disabled, false);
    assert.match(thrown.status, /unknown|confirm/i);
    assert.equal(thrown.href, 'fixture');
    assert.equal(thrown.writes, 1, 'no automatic retry');

    // What the real client does when the network call fails or is cut off (probed against supabase-js 2.118.0,
    // 2026-12-03): it resolves with status 0 and an error object. The row may have been stored, so the outcome
    // is unknown, not "something went wrong".
    const lost = await submit(file, buttonId, statusId, async () => ({ data: null, status: 0, error: { message: 'TypeError: Failed to fetch' } }));
    assert.equal(lost.rejected, false);
    assert.equal(lost.button.disabled, false);
    assert.match(lost.status, /unknown|confirm/i, file + ': a lost response is an unknown outcome');
    assert.doesNotMatch(lost.status, /TypeError|Failed to fetch/);
    assert.equal(lost.href, 'fixture');
    assert.equal(lost.writes, 1);

    // A refusal from the server is a failure, shown without the database's own error text.
    const refused = await submit(file, buttonId, statusId, async () => ({ data: null, status: 403, error: { message: 'new row violates row-level security policy' } }));
    assert.equal(refused.button.disabled, false);
    assert.match(refused.status, /went wrong/i);
    assert.doesNotMatch(refused.status, /row-level|policy/, file + ': the database error text is not shown to a visitor');
    assert.equal(refused.href, 'fixture');
  }

  // Both pages load the pinned, same-origin client and give each request a time limit.
  for (const file of ['index.html', 'macros.html']) {
    const source = fs.readFileSync(path.join(__dirname, file), 'utf8');
    assert.doesNotMatch(source, /<script[^>]*src="https?:\/\//, file + ' loads no third-party script');
    assert.match(source, /<script src="vendor\/supabase-js-2\.118\.0\.js"><\/script>/, file + ' loads the vendored client');
    assert.match(source, /createClient\([^\n]*AbortSignal\.timeout\(/, file + ' bounds each request');
  }
  console.log('PASS actual landing callbacks recover uncertain writes');
})().catch(error => { console.error(error); process.exitCode = 1; });
