## Purpose & direction

> DRAFT: confirm

**For:** anyone who opens the public site, with no accounts or sign-in; built by Jazz as a portfolio piece (the route's
comments call it "a portfolio demo"). Whether she is also its main daily user: unknown.
**Job:** turn the forecast for where you are into a short, plain-English plan for the day: what to wear, which
activities are great / ok / skip, and the best time window.
**Direction:** no roadmap in the repo, so unknown. Recent work points to: a hardened `/api/summarize` (server-built
prompt, cache, daily cap); the Haiku 4.5 → 5.5 move, measured by the model-comparison test but not made yet; keeping
dependencies current.
**Never:** a data dump instead of a decision; the Claude key in the browser (no `NEXT_PUBLIC_`); request text as prompt
input; AI spend without the cache and the daily cap.
**Constraints:** Next.js pages router on Netlify (Node 22; the API route is a serverless function); Open-Meteo and
BigDataCloud, both keyless; `ANTHROPIC_API_KEY` server-only; an in-memory, per-instance cache; Yarn 1.

Layout: By-Type (two Areas, Forecast and Recommendation; see `GLOSSARY.md`). Next.js keeps `pages/` (and `pages/api/`);
code goes in `components/`, `models/`, `services/` and `utils/` beside it (`styles/` holds the Tailwind entry,
`scripts/` the icon generator). Tests sit next to their code, except the API route's, which live in `__tests__/api/`
because Next serves every file under `pages/` as a route.

Setup, scripts and architecture: `README.md`.

## Agent skills

Matt Pocock's skills come from the `mattpocock-skills` plugin (`claude-plugins-official`), turned on for every Claude
Code session in this repo by `.claude/settings.json`.

### Issue tracker

Issues and specs live in this repo's GitHub Issues (gh CLI). See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage labels (needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix). See
`docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root, created only when a term or decision gets settled. See
`docs/agents/domain.md`.
