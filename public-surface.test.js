// Run with: node public-surface.test.js
// Only the site is served. Vercel publishes every tracked file that .vercelignore does not name. Audit 2026-12-03:
// the migrations, the design docs, the tests and .claude/launch.json all answered 200 on the production domain.
// Every tracked file must be either part of the site or named in .vercelignore.
const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const path = require('node:path');

const SITE = new Set(['index.html', 'macros.html', 'thanks.html', 'apply-guard.js', 'scrollcraft.js', 'scrollcraft.css', 'vendor/supabase-js-2.118.0.js']);
const NOT_SERVED_BY_VERCEL = new Set(['.gitignore', '.vercelignore', 'vercel.json']); // read by the platform, never published

// ponytail: reads the pattern shapes this repo uses (name, *.ext). Negation and ** are refused rather than half-supported.
const toRe = (p) => {
  assert.doesNotMatch(p, /^!|\*\*/, 'unsupported .vercelignore pattern: ' + p);
  const body = p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*');
  return new RegExp((p.includes('/') ? '^' : '(^|/)') + body + '(/|$)');
};
const ignoreFile = path.join(__dirname, '.vercelignore');
const ignored = (existsSync(ignoreFile) ? readFileSync(ignoreFile, 'utf8') : '')
  .split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map(toRe);

const tracked = execFileSync('git', ['ls-files'], { cwd: __dirname, encoding: 'utf8' }).split('\n').filter(Boolean);
const exposed = tracked.filter((f) => !SITE.has(f) && !NOT_SERVED_BY_VERCEL.has(f) && !ignored.some((re) => re.test(f)));
assert.deepEqual(exposed, [], 'these files would be served publicly; name them in .vercelignore');
for (const f of SITE) assert.ok(!ignored.some((re) => re.test(f)), f + ' is part of the site and must not be ignored');

console.log('PASS only the site is served: no tests, docs, schema or tooling');
