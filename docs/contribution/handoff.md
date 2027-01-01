# Marrow contribution — handoff

Updated: 2027-01-01 18:00 IST · Final closure pass at HEAD (pending push), on
`contrib/marrow-trust-and-actions`. This pass corrected three issues: `facts_verified`
now includes dates (a mismatched date prevents a verified verdict), Linux packaging uses
`git archive` for tracked-only source and verifies a real export from the extracted
package, and documentation distinguishes independent parser verification (JSON/CSV/EML
by Python stdlib) from custom structural assertions (ICS/MD). Native Linux (WSL Ubuntu +
Blood 0.0.28 + Clang 19): 256 picked / 256 executed / 256 passed / 0 failed; `blood check` 0
errors on Windows and Linux; `tools/check-sandbox.sh` all green; `blood build` OK;
`tools/verify-exports.sh` — JSON/CSV/EML by independent stdlib parsers, ICS/MD by custom
structural assertions; `tools/package-linux.sh` — `git archive` source, `blood pkg fetch`,
extraction test seeds store, approves, exports JSON (parsed) and reviews. Web 71/71 + tsc
clean + build OK. Windows VM: `blood check` + VM tests pass (host has no Clang/SDK for native).
CI run 53176778429 on `73a151f` (final SHA): all four jobs green — Web (10 steps), macOS (13
steps), Ubuntu (13 steps), Windows (8 steps). macOS executed this time, unlike the previous run
on `72d581e` which was cancelled with 0 steps (runner provisioning timeout). The provider boundary is
compile-enforced: every Live provider layer needs `{ Consent, Budget }`. Export is a local
read gated on an approved SaveDraft. Next: the owner decisions in `feature-parity.md` (platform
TLS, handle-based sandbox, OS keychain, signed release, build manifest, LICENSE); localization
is not begun and must wait until Windows and Linux feature gates are satisfied.

1. **Mission + current milestone.** Independent contributor campaign to strengthen Marrow's trust,
   evidence and approved-export story without changing its identity (Blood 0.0.20 native + Next.js
   web + Sarvam). Implemented: M00 baseline, M01 (web budgets/guards/contracts + native mirrors),
   M02a (approval journal, verified effects, recovery), M02c step 1 (transport host allowlist),
   M03b (dates overhaul) and DOC-01/TRUNC-01, M04's LIVE-03, M05 web exports, M06's web CI and log
   redaction. Remaining scope is listed in §5 and belongs to the maintainer.
2. **Workspace.** `C:\Projects\marrow-contribution`. `upstream` =
   https://github.com/rushilshahapurkar-sys/marrow.git (default branch `main` @
   `407366964aad54075a6d1f10c5108ca81fb1c640`). Branch `contrib/marrow-trust-and-actions`, 30
   commits ahead of upstream/main. `gh` CLI not installed; the PR step uses git + GCM, and the PR
   itself is opened through the API with the stored credential or via the compare URL.
3. **Git status / commits.** Clean tree, 90+ focused commits ahead of `upstream/main`, one per
   concern, in campaign order (see `git log --oneline upstream/main..HEAD`); all are pushed to
   the fork. The continuous completion campaign (2027-01-01) added: evidence scanner fixes
   (`e435119`), `marrow review` CLI source review (`8b7b08c`), `marrow version` (`c6d3fe6`),
   JSON export provenance (`9002c1f`), shared trust corpus (`f1db8b2`), consent disclosure
   (`279bf75`), transport allowlist tests (`7428a26`), budget accounting tests (`79301bb`),
   independent export parser verification (`1095f6b`), web source-review parity (`3ebc952`).
   No published history was rewritten.
4. **Tasks.** Done: M00; M01; M02a; M02c step 1; M03 dates + coverage; M04 LIVE-03; M05 exports;
   M06 web CI + redaction. Pending/owner: TLS-01 step 2 (platform transport), path-sandbox handle
   primitives (D-012), LANG-01 detection model, XLAT-02/LIVE-02 semantic validation + bilingual
   study, DOC-02 corpus, UX-01 sample labels, UX-02 review, UX-03 a11y test runner, REL-01 signed
   release, REL-02 build provenance, LICENSE, shared rate store wiring, MODEL-01 native shape check.
5. **39-ID closure summary.** See `audit-closure.md`: 22 CLOSED (web verified locally; native
   halves CI-pending), 8 PARTIAL with named remaining work, 9 OPEN needing maintainer decisions or
   resources this campaign could not supply. No status was inflated; every CLOSED row cites its
   repro.
6. **Flow.** `flow.md` is the as-built map at upstream 4073669; the M01–M05 commits changed the web
   call paths (budget, coverage fields, exports) and the native approval path (journal, staging,
   reconciliation) — refresh flow.md before the next code change.
7. **Decisions.** `decisions.md` D-001…D-014, including the two documented owner decisions
   (D-011 platform TLS transport, D-012 handle-based sandbox primitives) and the exports policy
   (D-013: no guessed date and no document quotation ever becomes a calendar promise).
8. **Environment (names only).** Node v24.19.0, npm 12.0.2, git 2.55.0.windows.2, Windows 11,
   PowerShell 7. Config names: `SARVAM_API_KEY`, `MARROW_HOME`, `MARROW_PULSE_DIR`,
   `MARROW_TOKEN_FACTORY_MODEL`, `BLOOD_CC`, `MARROW_ALLOWED_ORIGINS`, `VERCEL_URL`,
   `MARROW_SHARED_LIMIT`. No secrets in the repo or the log.
9. **Test evidence at the final commits.** web/: 71/71 offline tests pass, `npx tsc --noEmit`
   clean, `npm run build` OK. Native: `blood check` clean on Windows; `blood test` 256/256 on
   Linux (WSL Ubuntu, Blood 0.0.28, clang-19); `tools/check-sandbox.sh` all green; `blood build`
   OK; `tools/verify-exports.sh` — JSON/CSV/EML parsed by Python stdlib (independent parsers),
   ICS/MD checked by custom structural assertions; `tools/package-linux.sh` — `git archive`
   tracked-only source, extraction test seeds store, approves, exports JSON (parsed) and reviews.
   CI run 53176778429 on `73a151f` (final SHA): all four jobs green — Web, macOS, Ubuntu, Windows
   all executed and passed. npm audit at
   baseline: 0 known vulnerabilities (report date 2026-12-30; not proof of security).
10. **Known blockers/limitations.** (a) No macOS host — process-kill recovery is proven by
    deterministic crash-window simulations, not by kill -9; the failpoint harness remains owner/CI
    work. (b) No `gh` CLI. (c) LICENSE absent — nothing licensing-related was done. (d) No live
    provider calls were ever made; everything is offline/mock. (e) The translate budget covers the
    translate route; wiring plan/draft/brief/OCR into one shared per-request budget is listed as
    follow-up work in M01's scope (guard weights already bound the route's total spend).
11. **Next 1–5 concrete steps for a maintainer.** (1) Run the CI matrix on this branch; fix any
    Blood compile/test findings (the host could not). (2) Decide D-011 and D-012. (3) Review the
    approval-journal migration path against a real store (backup first; the journal table is new
    and `revision` defaults to 0). (4) Wire a shared rate store or keep `MARROW_SHARED_LIMIT`
    unset with the disclosed best-effort behaviour. (5) Then consider LANG-01/XLAT-02 with a real
    bilingual study.
12. **PR readiness/auth.** All commits are pushed to the fork at
    `origin/contrib/marrow-trust-and-actions` (HEAD `3ebc952`). No pull request is opened: this
    campaign grants fork checkpoint publication, not the final upstream PR submission. The compare
    URL is
    https://github.com/rushilshahapurkar-sys/marrow/compare/main...PrathamKapoor:marrow:contrib/marrow-trust-and-actions
    Git identity: PrathamKapoor <prathamkapoor027@gmail.com>; `origin` = fork,
    `upstream` = rushilshahapurkar-sys/marrow. Never pushed to upstream; never merged.
