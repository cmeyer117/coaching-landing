# coaching-landing

The public landing site for the coaching brand: a static site on Vercel, no build step and no server code. Follows `G:\My Drive\Claude\docs\engineering-standard.md`.

## Pages

- `index.html`: the landing page and the "Apply for Coaching" form.
- `macros.html`: the free macro calculator; shows the result after storing the lead.
- `thanks.html`: shown after an application is stored.
- `apply-guard.js`: honeypot, minimum fill time and attribution clamping for the apply form (pure helpers).
- `scrollcraft.js` / `scrollcraft.css`: the scroll animation library the landing page uses.
- `vendor/supabase-js-2.118.0.js`: the Supabase client, pinned and served from this site (the same file the coaching app vendors). No script is loaded from a third party.

## Where the forms write

Both forms insert with a publishable key under an insert-only policy for anonymous visitors. Nobody can read rows back through that key.

- Apply form: `coaching_inquiries` in the coaching app's Supabase project (`bygkogytbxinubsnkwje`). The owner dashboard's Applications card reads it. The table and its policy are defined in the coaching-app repo (migration 0008), not here.
- Macro calculator: `macro_leads` in the same coaching project, defined in coaching-app migration 0016 (anon insert-only). It used to write to the older shared project (`vikpcejlyxieguorwysf`); that table held 0 rows when moved.

`supabase/migrations/` holds the SQL these tables were first created with. It is a record, not a pipeline: nothing applies it automatically.

A submit has three outcomes, each with its own message: stored, refused by the server, and unknown (the network failed or the 20 s time limit cut in, so the row may or may not be stored). The Supabase client reports the unknown case by resolving with status 0, not by throwing.

## Tests

```
node --test
```

Runs `apply-guard.test.js`, `form-recovery.test.js` (each page's submit callback with a faked client), `form-wiring.test.js` (each page's script against the real vendored client with only the network faked) and `public-surface.test.js` (only the site's own files are served).

## Deploy

A push to `master` is the production deploy (Vercel, project `coaching-landing`). Production domain: `https://coaching-landing-nu.vercel.app`. There is no health endpoint; a deploy is live when the project's latest production deployment is READY at the pushed commit and the changed file is served.

`.vercelignore` keeps tests, docs, migrations and tooling off the site; `vercel.json` sets the security headers. A new file that is not part of the site must be named in `.vercelignore`, and `public-surface.test.js` fails until it is.
