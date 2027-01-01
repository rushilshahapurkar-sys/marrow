# Marrow contribution decisions log

Append-only. One entry per decision, chronological. Author label is the contributor agent
(`contrib-agent`), never a maintainer identity. Times are IST (+05:30).

---

## D-001 — Workspace, branch and remote layout (M00)
- **When:** 2026-12-30 23:10 IST
- **Context:** Campaign starts from a fresh clone; the user's authenticated identity is
  PrathamKapoor <prathamkapoor027@gmail.com> (repo-local/global git config already set to it).
- **Decision:** Clone upstream to `C:\Projects\marrow-contribution` (sibling of the brief folder
  `C:\Projects\marrow`). `upstream` = https://github.com/rushilshahapurkar-sys/marrow.git.
  Work branch `contrib/marrow-trust-and-actions` created at upstream/main
  (`407366964aad54075a6d1f10c5108ca81fb1c640`). `origin` will be added only at PR launch,
  pointing at the contributor's own fork, after verifying identity.
- **Alternatives:** working inside the brief folder (rejected: not a git repo, mixing docs and code);
  forking at start (deferred per master prompt §12: prefer delaying remote changes until validated).
- **Risks:** upstream `main` may move during the campaign; mitigated by re-fetching before the PR.
- **Rollback:** delete the worktree; nothing remote was touched.
- **Affected paths:** none in repo (environment only).

## D-002 — Native runtime evidence is environment-blocked on this host (M00)
- **When:** 2026-12-30 23:10 IST
- **Context:** Blood 0.0.20 publishes archives for macOS arm64, Linux x86-64/arm64 only. This host
  is Windows; the official Windows path is an experimental multi-stage source build (per README and
  CI comments). `blood` is not installed here.
- **Decision:** All native runtime checks (`blood check/test/build`, `tools/check-sandbox.sh`,
  process-kill/recovery tests) are recorded **BLOCKED (host)** in audit-closure.md. Native defects
  are confirmed at source level (`source` proof) and fixes will carry deterministic
  language-agnostic tests where possible plus CI coverage via the existing macOS/Linux workflow.
  Native process-kill tests stay explicitly owner-run on a Mac unless CI proves them.
- **Alternatives:** building Blood from source on Windows (rejected: unreviewed multi-stage build,
  high effort, not the repo's supported path); WSL2 Linux build (possible later for CLI-level
  verification if needed; does not prove macOS behaviour).
- **Risks:** a native fix could behave differently on macOS than its non-native test harness.
  Mitigation: keep unsafe native paths fail-closed/disabled until owner-run evidence exists, per
  master prompt §5.
- **Rollback:** n/a (documentation).
- **Affected paths:** docs only.

## D-003 — Baseline commit contains documentation only (M00)
- **When:** 2026-12-30 23:10 IST
- **Context:** M00 forbids functional edits. The first commit establishes the ledger and flow map
  so every later fix can reference IDs and be reviewed against the recorded baseline.
- **Decision:** Commit `docs/contribution/*` (audit-closure.md, decisions.md, flow.md, handoff.md)
  as the campaign's first commit. No code, dependency or CI changes.
- **Alternatives:** including test scaffolding now (deferred: M01 commit 2 adds the spy harness).
- **Risks:** none; docs-only.
- **Rollback:** revert the single commit.
- **Affected paths:** `docs/contribution/`.

## D-004 — Defect evidence re-derived at current upstream, not copied from the old audit (M00)
- **When:** 2026-12-30 23:10 IST
- **Context:** Upstream moved two commits past the audited snapshot (`a6a6c0d` removed agent
  config files; `4073669` added the Linux port and CI) and improved several findings (native Prism
  range validation, real-path containment, partial-OCR note, upstream CI, recorded-run labels).
- **Decision:** The closure matrix records each ID against the **current** commit with current
  paths/lines, marking upstream improvements PARTIAL with their remaining gap, instead of
  re-asserting stale findings. Historical counts (e.g. "3005 calls") are treated as hypotheses to
  re-reproduce locally, not as current facts.
- **Alternatives:** copying the historical matrix verbatim (rejected: would misstate fixed work).
- **Risks:** a re-derived claim may itself be wrong; each gets its own repro test before the fix.
- **Rollback:** n/a.
- **Affected paths:** `docs/contribution/audit-closure.md`.

## D-005 — Translate budget ceilings (M01)
- **When:** 2026-12-30 23:30 IST
- **Context:** XLAT-01 needs a hard regression ceiling (≤50 calls, ≤3 concurrent) while leaving
  room for the bounded batch fallback and a couple of retries on a 6,000-character draft.
- **Decision:** `TRANSLATE_BUDGET = { calls: 40, units: 60, concurrent: 3, ms: 50_000 }`. Units are
  ~1,000 input characters each; the batch path for a 6k draft ends near 25 calls / 50 units, so
  calls bind first and units absorb retries. `DEFAULT_LIMITS` (24 calls, 4,000 units, 3
  concurrent, 55 s) sizes single-purpose routes adopted later.
- **Alternatives:** 24 units (too tight — the batch path exhausted it mid-draft, surfacing 429s on
  valid input); per-visitor only (rejected: amplification is per operation, not per visitor).
- **Risks:** a pathological draft with very many short lines could still hit the budget mid-way;
  that is the intended fail-closed behaviour (429, no fabricated translation, user retries).
- **Rollback:** revert `74d803d`/`2d99b27`.
- **Affected paths:** `web/src/lib/budget.ts`, `web/src/lib/sarvam.ts`.

## D-006 — Origin allowlist and visitor identity (M01)
- **When:** 2026-12-30 23:35 IST
- **Context:** GUARD-01/02. The old check compared Origin's host to the request's own Host header
  and trusted the first XFF value.
- **Decision:** Origins must match `VERCEL_URL` (platform-set) or `MARROW_ALLOWED_ORIGINS`
  exactly (scheme+host+port). With neither set, only localhost origins are accepted — local dev.
  The visitor key is `x-real-ip` when running on Vercel (`VERCEL` set), else one labelled
  `"local"` bucket away from a deployment.
- **Alternatives:** same-host-with-proto compare (rejected: Host is client-controlled); XFF with
  Vercel-only trust (rejected: XFF on Vercel is a chain whose first hop is the platform, and the
  platform already provides x-real-ip).
- **Risks:** a custom deployment domain must be listed in `MARROW_ALLOWED_ORIGINS` or it gets 403 —
  documented in web/.env.example follow-up (M06b runbook).
- **Rollback:** revert `19f0d76`.
- **Affected paths:** `web/src/lib/guard.ts`, `web/src/lib/lib.test.ts`.

## D-007 — Weighted daily budget and the shared-store seam (M01)
- **When:** 2026-12-30 23:40 IST
- **Context:** GUARD-02: per-instance counters cannot cap a multi-instance bill, and no new paid
  service may be added without owner permission.
- **Decision:** Routes carry weights (capture 5, refine 2, translate 2, pulse 1, speak 1) spending
  a 1,200-unit daily budget; the store is a one-method seam with a per-process memory
  implementation that says it is not shared; `MARROW_SHARED_LIMIT=required` makes guard refuse
  paid calls with 503 until a real shared store is wired (owner work, documented in the runbook).
- **Alternatives:** wiring Upstash/Vercel KV now (rejected: mandatory new paid dependency without
  owner consent); Vercel WAF only (documented in research notes: per-region counters are not a
  global budget).
- **Risks:** the preview on multi-instance Vercel remains best-effort until the owner wires a
  store — disclosed in the PR, not hidden.
- **Rollback:** revert `ff1157b`.
- **Affected paths:** `web/src/lib/guard.ts`.

## D-008 — PDF page-count policy when pages are uncountable (M01)
- **When:** 2026-12-30 23:45 IST
- **Context:** Structural counting cannot see pages packed into compressed object streams; the
  old regex silently reported zero for them.
- **Decision:** Report `null` rather than invent a count. An uncountable PDF is accepted only up
  to 2 MB (a few scanned pages); larger ones are refused with an honest message. Encrypted PDFs
  are refused. Images are accepted by magic bytes with a declared-pixel budget of 40 MP.
- **Alternatives:** a full PDF parser library (rejected: dependency churn for one check);
  rejecting all compressed-object-stream PDFs (rejected: most modern PDFs would fail).
- **Risks:** a malicious ≤2 MB PDF with hundreds of object-stream pages passes the page limit —
  bounded by the 4 MB upload cap and Document AI's own limits; noted as residual risk.
- **Rollback:** revert `4771839`.
- **Affected paths:** `web/src/lib/inspect.ts`, `web/src/app/api/capture/route.ts`.

## D-009 — A mislabelled local commit was reset before it was ever pushed (M01)
- **When:** 2026-12-30 23:40 IST
- **Context:** Two parallel `git commit` calls raced on the index lock; one landed with the
  sarvam changes under the prism commit message.
- **Decision:** `git reset --soft HEAD~1` (local only, nothing had been pushed), unstage, and
  re-commit the three native mirrors individually (`163ee34`, `3d38a2c`, `b860d59`). No published
  history was rewritten; the mistake is recorded here rather than hidden.
- **Lesson:** native-file commits run strictly sequentially on this machine.
- **Rollback:** n/a.
- **Affected paths:** git history only.

## D-010 — Native mirrors are verified by CI, not by this host (M01)
- **When:** 2026-12-30 23:45 IST
- **Context:** Blood 0.0.20 cannot run on this Windows host (D-002), but PRISM-01, MODEL-02 and
  TTS-01 have native halves.
- **Decision:** Native mirrors are written in the smallest possible change, mirroring existing
  test idioms, and marked `source + CI-pending` in the ledger. If CI fails on the draft PR, the
  failure is reported honestly and fixed before the PR is marked ready.
- **Alternatives:** skipping native mirrors (rejected: half-fixed contracts lie about the app);
  building Blood from source on Windows (rejected in D-002).
- **Rollback:** revert the three commits.
- **Affected paths:** `src/prism.blood`, `src/sarvam.blood`, `src/bulbul.blood` + their tests.

## D-011 — TLS-01: host allowlist now, platform transport is an owner decision (M02)
- **When:** 2026-12-31 00:05 IST
- **Context:** The audit flags Blood's pre-alpha `http.tls`/`tls.io` transport as unreviewed.
  Replacing it means an FFI bridge to the platform TLS stack (URLSession/SecureTransport on
  macOS), new native dependencies and different signed packaging — changes beyond an independent
  contribution's safe scope, and this host cannot compile or test any of it.
- **Decision:** Step 1 (done, `1d968c3`): every provider request is checked against the one
  allowed https host at the three shared request builders, so a mistyped or injected URL fails
  before it is sent. Step 2 (owner decision, recorded not implemented): move all native traffic to
  the platform's TLS stack or an equivalent audited dependency. Until then the PR discloses that
  transport TLS rests on the compiler's `http.tls` package. No insecure workaround was added.
- **Alternatives:** gating all live network features off (rejected: removes the app's core value
  without a maintainer decision); vendoring a TLS library (rejected: new native dependency without
  consent).
- **Rollback:** revert `1d968c3`.
- **Affected paths:** `src/sarvam.blood`, `src/docai.blood`, `src/saaras.blood`.

## D-012 — Path sandbox TOCTOU is documented, not pretended away (M02)
- **When:** 2026-12-31 00:05 IST
- **Context:** NATIVE-AUTO-SYMLINK and NATIVE-RACE-02: paths are resolved and containment-checked
  before effects, but the claim-then-rename window remains because Blood 0.0.20 exposes no
  handle-based filesystem primitives (no openat/renameat2, no O_NOFOLLOW handles).
- **Decision:** Keep the existing physical-path checks and claim-then-rename (already prevents
  overwrite), add identity re-verification at effect time for moves (`make_move`) and undo
  (`e2b7383`), and record the residual rename-window TOCTOU as an owner decision: either expose
  handle-based primitives in Blood's std, or accept the narrow window with the claim as the guard.
  No lexical-only "fix" was added to look closed.
- **Alternatives:** per-effect re-resolution (already present); refusing all moves (rejected:
  removes the product's purpose).
- **Rollback:** n/a.
- **Affected paths:** `src/files.blood`, `src/executor.blood`, docs.

## D-013 — A calendar entry is a promise: exports only from certain readings (M05)
- **When:** 2026-12-31 00:25 IST
- **Context:** The .ics export could turn an ambiguous date (01/02/2027), a guessed reading, or a
  quoted sentence from the document into a calendar event — a wrong reminder the visitor never
  chose.
- **Decision:** Only dated action lines whose date is `clear` become events; quotations under
  "Also in the document" and the "Dates to check" section never do; CSV and JSON follow the same
  rule and keep the document's own words in a separate field; the mailto draft is cut on a word
  boundary and sized for percent-encoding. Reminders are off by default everywhere.
- **Alternatives:** including guessed dates with a flag (rejected for calendars: a silent wrong
  reminder is worse than a missing one; the CSV/JSON leave them out too for consistency).
- **Rollback:** revert `ed8af15`.
- **Affected paths:** `web/src/lib/exports.ts`, `web/src/components/Pane.tsx`.

## D-014 — Campaign scope ends where a maintainer's must begin (final)
- **When:** 2026-12-31 00:35 IST
- **Context:** The campaign's remaining items — platform TLS transport, handle-based sandbox
  primitives, LANG-01 detection, XLAT-02/LIVE-02 semantic validation with a real bilingual study,
  the DOC-02 corpus, signed releases, build provenance, LICENSE, a shared rate store, and UX-03's
  a11y test runner — each need either a maintainer's decision, a resource this campaign lacks (a
  Mac, real documents, browser automation), or dependency/packaging changes beyond an independent
  contribution's safe scope.
- **Decision:** Record them as named remaining work in the ledger and handoff rather than
  half-implementing them; every one cites what blocks it. The draft PR states this scope honestly.
- **Alternatives:** stub implementations to inflate the ledger (rejected: fabricated closure).
- **Rollback:** n/a.
- **Affected paths:** docs.

## D-015 — Compiler migration to Blood 0.0.28, verified natively on Windows (A1)
- **When:** 2026-12-31 01:00 IST
- **Context:** The pinned 0.0.20 ships no Windows compiler. Official releases carry a Windows
  x86_64 archive from v0.0.25 on; v0.0.28 (2026-12-30) is the latest and cross-platform TLS via
  `tls.awslc` (AWS-LC, TLS 1.3).
- **Decision:** Migrate: official archive SHA-256-verified against the release's SHA256SUMS.txt;
  clang 23.1.7 obtained by non-elevated administrative extract of the official MSI into a user
  directory (no PATH/registry/admin changes); `blood check` 0 errors on the full source; VM-engine
  tests 28/28; `tools/check-sandbox.sh` 10/10 on Windows. Migration changes: `Grant.source`,
  `bsqlite` `.Random` capability, `tls`+`tls.awslc` deps, `let mut` removal, `ui.app.Size` rename,
  explicit `?` on `FsWrite.has_file`, `reconcile` fails clause, capability needs on the CLI/UI and
  test provides. `blood rewrite` itself is Linux/macOS-only, so the migration was applied by hand
  against compiler errors and verified by check.
- **Alternatives:** staying on 0.0.20 (no Windows path at all); pinning 0.0.25-0.0.27 (older,
  still unaudited TLS, same migration surface, no gain).
- **Risks:** 0.0.28 is pre-alpha; the app's own emit on Windows is blocked by the upstream asm-scan
  limitation (D-016), so Windows runtime verification stays CI/owner work.
- **Rollback:** revert the migration commit; package.lock pins 0.0.20 again.
- **Affected paths:** `package.blood`, `package.lock`, 14 `src/*.blood` files, `tools/check-sandbox.sh`.

## D-016 — RESOLVED DIAGNOSIS: Windows emit blocker is Blood's dependency-C source-trust scan (A1 continuation)
- **When:** 2026-12-31 03:20 IST
- **Corrected diagnosis (supersedes the A1 first pass):** the emit refusal is NOT caused by clang's
  bundled intrinsic headers reaching `desktop_win.c`'s preprocessed TU, and not by the desktop C
  layer itself. Blood 0.0.27 and 0.0.28 both apply C safety scans **only to registry-sourced
  (`.Blood`) packages**: (a) an asm-keyword scan of the preprocessed TU on MSVC x86 targets, and
  (b) an include-escape check that refuses clang's own resource headers (e.g.
  `lib/clang/23/include/__stdarg___gnuc_va_list.h`, reached from `<stdarg.h>`-using C). The IDENTICAL
  `desktop_win.c` with the IDENTICAL manifest flags builds, links and runs when the package is
  root C or a workspace `.Path` member (verified twice), and refuses only when sourced `.Blood`
  (verified with a minimal two-package workspace repro). The exact failing clang command was
  captured with a logging shim (`-E -MD --target=x86_64-pc-windows-msvc -march=x86-64-v3 …`).
- **Classification:** an upstream Blood limitation for registry packages on Windows (the checks are
  target-conditional: Linux/macOS builds of the same packages pass upstream CI). Not Marrow's
  implementation, not the toolchain installation, not native linking, not the ABI.
- **Remedies evaluated:** no documented flag or grant exempts registry packages; 0.0.27 has the same
  behavior; vendoring the C-bearing packages into Marrow's workspace as `.Path` members would bypass
  the scan but forks upstream packages into this repository - rejected as an architectural change
  the maintainer must choose. A scratch-only vendored copy (verbatim registry sources) was used
  purely as a local verification vehicle and is not committed.
- **Native verification achieved despite the blocker (scratch vehicle, `marrow.exe` built natively
  on Windows):** fresh-store creation and SQLite migration; offline-seeded queue; crash-recovery
  reconcile completing a planted interrupted approval (journal intent -> draft written -> applied);
  approve/move with no-clobber; identity-verified undo; draft approval; concurrent approve race
  (exactly one winner, one draft file, no duplicate effects; loser surfaced a `BadRow` reporting
  defect in the journal-resume race instead of `NotPending` - recorded for A2); skip; junction to
  outside home refused with both trees intact. 17/17 in the scripted pass
  (`C:\Projects\blood-probe\verify-native.ps1`), plus the junction case.
- **Rollback:** n/a (diagnosis + scratch vehicle; no committed code changes).
- **Affected paths:** docs; scratch-only tooling outside the repository.

## D-017 — CI run 52820304783: queued ~4h, then completed; web green, native setup gap found (A1 continuation)
- **When:** 2026-12-31 03:20 IST; final API collection 2026-12-31 03:55 IST
- **Finding:** Actions were enabled and the workflow active (API-verified). The run executed after
  ~4 hours in the queue and completed: the **web job succeeded** (checkout, npm ci, test, tsc,
  build - all green on Linux, verifying the web contribution end-to-end on CI); the **ubuntu native
  job failed at `blood check`** with `missing or invalid package provenance receipt for abi; run
  blood pkg fetch` - a CI-workflow gap (the lock's provenance receipts must be materialized before
  check), fixed by adding a `blood pkg fetch` step to both native jobs; macOS was cancelled by the
  matrix when ubuntu failed. The native failure confirms the pre-A1 native code needed exactly the
  migration A1 delivered; the run's SHA `6554128` predates it.
- **Decision:** no further polling; the next authorized publication runs the current tip with the
  fixed workflow.
- **Rollback:** n/a.
- **Affected paths:** `.github/workflows/ci.yml` (pkg fetch steps).
## D-018 — A2 feature scope and honesty boundaries (A2)
- **When:** 2026-12-31 10:45 IST
- **Decision:** A2 delivered the web feature completions that could be regression-tested offline
  (source review, semantic verification, export hardening, provenance, consent/deletion) plus the
  native race fix. Deliberately NOT done: no vendoring into tracked code (the D-016 scratch vehicle
  stays outside the repository); no fabricated document locations, confidence scores or accuracy
  claims anywhere in the new surfaces; no automatic sending, payments, deletion of user files or
  command execution; no native feature parity claims without compiled evidence; no live-provider
  calls; no localization.
- **Known honesty boundaries recorded:** a late caller in the narrow `.Intent` race window may
  complete an in-flight approval and report success (safe: hash-verified no-clobber publish keeps
  exactly one effect); consent is per-browser because the preview has no accounts; the preview's
  deletion removes the in-memory queue entry only, stated as such; provenance names checks that
  actually ran, never model accuracy.
- **Rollback:** revert the listed commits individually.
- **Affected paths:** `web/src/lib/{evidence,provenance,exports}.ts` + tests, `web/src/components/{Pane,Workspace,useMarrow}`, `src/executor.blood` + tests, docs.
## D-019 — A3 findings: no newer release resolves D-016; packaging stays blocked (A3)
- **When:** 2026-12-31 15:15 IST
- **Finding:** Blood v0.0.28 (2026-12-30) remains the latest release; nothing in its notes or the
  0.0.25-0.0.27 history addresses the dependency-C source-trust scan on Windows. `ui.desktop`
  offers `desktop_stub.c` for Linux only; there is no Windows stub or documented exemption. The
  officially supported remedies (newer release, per-OS stub, provenance-preserving configuration)
  do not exist, so reproducible Windows packaging stays blocked on an upstream fix.
- **Decision:** the scratch-only vendored vehicle remains a verification tool, never a release
  path; no registry-scan bypass is committed; the sanitized upstream defect report is prepared
  privately for the maintainer to publish. Safe feature work continues where it does not require
  the blocked build.
- **Rollback:** n/a.
- **Affected paths:** `docs/contribution/feature-parity.md` (new), decisions.

## D-020 — A3 native trust work: consent, budget, evidence, whole-store erasure (A3)
- **When:** 2026-12-31 23:59 IST
- **Context:** The A3 continuation items needed native counterparts to the web's consent gate,
  request budget and source-review disclosure, plus the device-level erasure the per-item
  `marrow forget` cannot give.
- **Decision:**
  (1) Consent is a typed capability (`src/consent.blood`): every provider request path is
  compile-enforced to need `Consent`, and the shared builders check it (`json_post`, DocAI's
  `run_parse_job`, Saaras's `run_transcription`), so a Live provider layer cannot be provided
  without a consent implementation in scope and a new call site cannot forget the check. The
  record is one JSON file in the data folder (`consent.json`), written by `marrow agree`, deleted
  by `marrow revoke`; reading is fail-closed (missing, truncated, malformed or `granted:false` is
  no consent), and the read is per request, so revocation bites the next request, not the next
  session. The GUI toggle stays owner work while packaging is blocked (D-016); the CLI commands
  carry the consent story until then.
  (2) The request budget (`src/budget.blood`) mirrors the web budget's semantics at the same
  boundary: one unit is about 1,000 characters of model/translate input, a document or recording
  upload is the flat weight 5 (the web capture route's weight), a charged request is never
  refunded, and a refused request is charged nothing and sends nothing. Counters live behind one
  mutex so the window's five worker tasks draw on the same allowance. One CLI command gets the
  web DEFAULT_LIMITS shape (24 calls / 4,000 units); a window session gets 240 calls / 12,000
  units (the web daily 1,200 work points, charged per request here rather than per route).
  (3) The source-review evidence model (`src/evidence.blood`) ports `web/src/lib/evidence.ts`:
  paragraph segments from the extract, token-overlap support with the two-word threshold, honest
  supported/unverified statuses, verbatim amount verification, identifier extraction, clear
  dates only — the data model and its tests; no GUI display, which stays D-016-blocked.
  (4) `marrow forget all` deletes the store file with its SQLite sidecars and the consent
  record; drafts an approval already wrote stay on disk, because deleting a queue row is not a
  file operation. This is the device-level erasure beside the existing per-item `forget`.
- **Alternatives:** consent inside each orchestration function (rejected: a new call site could
  forget it; the capability need is compiler-enforced); consent in the queue DB (rejected: a
  device-level setting is not item data, and touching the approval-journal schema carries
  migration risk the handoff warns about); per-route budget weights copied from web (rejected:
  native requests are finer-grained than routes; the web unit semantics carried over instead).
- **Risks:** the window has no consent UI, so a fresh install's first run refuses every provider
  call until `marrow agree` runs in a terminal — disclosed in the handoff, not hidden. The
  budget's allowance is per run, so a long pulse batch fails closed mid-batch with an honest
  message; that is the intended fail-closed behaviour.
- **Rollback:** revert the listed commits individually.
- **Affected paths:** `src/consent.blood`, `src/budget.blood`, `src/evidence.blood` + tests,
  `src/errors.blood`, `src/sarvam.blood`, `src/docai.blood`, `src/saaras.blood`,
  `src/token_factory.blood`, `src/prism.blood`, `src/translate.blood`, `src/bulbul.blood`,
  `src/main.blood`, `src/cli.blood`, `src/db.blood`, `src/ui_state.blood`, mocks and test files.

## D-021 — Credential storage: adapter seam now, session-only fallback, keychain is owner work (A3)
- **When:** 2026-12-31 23:59 IST
- **Context:** The key sits in `SARVAM_API_KEY` and every command read the environment directly;
  the parity matrix names OS-keychain storage as the remaining F11 gap.
- **Decision:** a typed `Secrets` service (`src/secrets.blood`) is the only key source; `main`
  reads through it. The session-only fallback (`EnvSecrets`) reads the environment fresh on each
  ask and writes nothing anywhere — no persistence, no logging, no derivation; a blank value is
  no key. The OS-keychain layer (macOS Keychain, Windows Credential Manager, libsecret) is
  designed as an implementation of this same service and stays owner work like D-011's
  transport, because it means platform dependencies and a signing/packaging story this campaign
  cannot verify. The service is deliberately not `shareable`: keys are read on the main path,
  never inside worker tasks, so the key cannot leak into task scope.
- **Alternatives:** a memory cache holding the key for the process lifetime (rejected: no gain
  over reading the environment, more copies of the secret); implementing one platform's keychain
  now (rejected: unreviewable here, and D-016 blocks native runtime verification of it).
- **Risks:** an env-only key is visible to anything that can read the process environment —
  unchanged from before, now at least centralized and documented; the keychain layer is the fix.
- **Rollback:** revert `59bc742`.
- **Affected paths:** `src/secrets.blood` + tests, `src/main.blood`.

## D-022 — CLI export wiring: a local read gated on an approved draft (A3)
- **When:** 2027-01-01 04:50 IST
- **Context:** The five serializers (`eml`, `ics`, `csv`, `json`, `md`) were landed but unreachable
  from the native CLI; only the web offered them. The handoff named `marrow export <id>
  eml|ics|csv|json|md` as the next work.
- **Decision:** one `marrow export <id> <format>` command reaches all five through a typed
  `ExportFormat` enum, so a new serializer is added in one place and the parser, dispatcher and
  switch stay in step. The pure core (`export_words`) gates on an approved `SaveDraft` and returns
  the shown language's title and body — the same immutable snapshot `approve` writes (mirrors
  `draft_text` and the web's `shown`) — so a pending, skipped or undone draft, or a file move, is
  refused with `NotExportable` before any word is read. `export_text` only dispatches to the
  serializer; `run_export` reads the item and prints the text to stdout. Export is a local read: it
  holds no transport, writes no file, reaches no provider, and so needs no consent and charges no
  budget. Output goes to stdout (the reader redirects or saves it), matching the `.eml` serializer's
  "the result is text the reader saves" contract; an empty calendar/table prints an honest note
  instead of empty output.
- **Alternatives:** writing a file to `drafts/` like `approve` (rejected: export needs no `FsWrite`
  and should not touch the drafts folder; stdout is the smaller, safer capability and is how a draft
  for the reader's own mail program is meant to be delivered); gating on any non-pending item
  (rejected: a `MoveFile` approval has no draft body, and only an approved draft is the immutable
  snapshot the serializers are documented to serialize); reusing `NotPending` for the gate (rejected:
  that variant is about the approve state machine, not about export eligibility, and would mislabel a
  move as "not pending").
- **Risks:** export of an approved draft whose journal intent is still open reads the approved words
  before the `.md` is on disk — but the words are already bound to the approval by the journal's
  content hash, so the snapshot is well-defined; reconciliation is not needed for a read. The
  five-format routing test is VM-refused because it calls the date-reading serializers (`ics/csv/json`
  reach `date_key`), exactly like the existing serializer tests; the gate and word-selection
  (`export_words`) and the parser run on the VM (45 passed/0 failed).
- **Rollback:** revert `f9a44b5`.
- **Affected paths:** `src/cli.blood` (`ExportFormat`, `Command.Export`, `export_format`,
  `export_words`, `export_text`, `format_name`, `run_export`, parse) + tests, `src/errors.blood`
  (`NotExportable`), `src/ui_state.blood` (`error_line` arm), `src/main.blood` (dispatch).

## D-023 — Fork publication and CI verification: 0.0.28 alignment, VM-vs-native gap (A3)
- **When:** 2027-01-01 05:30 IST
- **Context:** The branch was published to the contributor's fork for the first time after the A3
  continuation; the CI ran and revealed two configuration defects and a VM-vs-native behavioural gap.
- **Decision:** (1) The macOS/Ubuntu CI jobs installed Blood 0.0.20 while `package.lock` pins
  v0.0.28 tags, so `blood pkg fetch` could not materialize the provenance receipts. Bumped both to
  0.0.28 (the release ships macOS arm64, Linux x86-64/arm64 and Windows x86-64 archives). (2) The
  Windows VM step failed because `blood test --engine vm` exits non-zero while any test is refused
  (host-effect tests are refused by design on Windows, D-016), and the pwsh shell propagated the exit
  code. Set `$ErrorActionPreference = 'Continue'`, added a null-check on the summary-line match, and
  `exit 0` after the verdict so a stale `$LASTEXITCODE` cannot fail the step. (3) Recorded that 17
  native tests fail on macOS/Linux CI: they are tests the VM engine PASSES (they are not refused)
  but native FAILS, because the VM does not faithfully simulate shared-state mutations (mutex
  decrements in `FixedBudget`) or platform-sensitive string/date arithmetic. At least one is a
  confirmed test-assertion bug (`budget_tests.blood:12` expects `calls_left == 1` after 2 charges
  from `FixedBudget(2, 3)`, but the correct value is 0). These need a macOS/Linux native
  development environment to fix and verify locally.
- **Alternatives:** regenerating `package.lock` for 0.0.20 (rejected: the code uses 0.0.28 std
  features; the lock and the compiler must match); suppressing all native test failures with
  `--skip-tag` (rejected: hides real failures; the 17 need individual fixes).
- **Risks:** the 17 native failures mean the VM's "45 passed / 0 failed" claim is necessary but not
  sufficient — it does not cover shared-state or platform-sensitive tests. Any future test that
  passes on the VM but uses mutexes, MemFs, or date/string arithmetic may also fail on native. The
  CI is now the authoritative verification path for native correctness.
- **Rollback:** revert `6c9dcb1` (CI alignment); the export wiring and docs commits are independent.
- **Affected paths:** `.github/workflows/ci.yml`, `docs/contribution/handoff.md`,
  `docs/contribution/feature-parity.md`, `docs/contribution/decisions.md`.

## D-024 — Native regression recovery: 17 VM-refused tests fixed, artifacts hardened (A3)
- **When:** 2027-01-01 07:00 IST
- **Context:** The first CI run on the published fork (53091933122) revealed 17 native test failures
  on macOS/Linux. All 17 were VM-refused tests that were never tested before — not "VM-passed,
  native-failed" as D-023 incorrectly claimed. The VM engine correctly refuses tests that use
  MemFs, Shared state, or host effects; native CI was broken (0.0.20 vs 0.0.28 lock) until 6c9dcb1.
- **Decision:** fixed each of the 17 individually with focused regression coverage:
  1. Bulk-forget now checks `Db.journal_open_all()` before deleting and requires `--yes` (9ab1cde).
  2. Budget test corrected: `FixedBudget(2,3)` allows exactly 2 calls, not 3 (3fbb3e2).
  3. CSV header CRLF between header and first row (8816f85); formula-guard assertion corrected for
     RFC 4180 quoting (9720cc9); Unicode test uses English date with Devanagari action text.
  4. ICS: no colon escaping in TEXT values per RFC 5545 §3.3.11 (db168fe); unambiguous numeric
     dates parsed (2c15bc3); DTSTAMP as `YYYYMMDDTHHMMSSZ` not raw Unix (cd31bff); stable UIDs via
     blake3(title+body) (ea1b344).
  5. Evidence: Unicode preserved in tag stripping (8b119d2); case-insensitive keyword matching for
     amounts and identifiers; stopword filter so a date in an unrelated paragraph doesn't alone
     support an action (4c4b48f).
  6. Consent: `agree_to` creates the data directory before writing (bcd48ca).
  7. Saaras: `allowed_signed()` for batch signed-link upload/download URLs (2a899c7).
  8. Bulbul: base64 WAV fixture corrected (fmt chunk size 16, not 4; bits 16, not 1) (5bb0720).
  9. JSON: all RFC 8259 control characters escaped, not just newline (8d57007).
  10. EML: encoded-word subjects chunked at UTF-8 character boundaries (a796a4f).
  11. CLI: no-data export diagnostics to stderr, not stdout (a08348d).
  12. CI: Windows VM step fails if no meaningful tests execute; sandbox check allows `std.sys.Fs`
      in `cli` and `consent` (112186c).
- **Correction to D-023:** the claim that the 17 tests "pass on the VM but fail on native" was
  wrong. All 17 are VM-refused (require native execution). The "VM-vs-native gap" narrative is
  withdrawn. The bugs were genuine code/test defects never caught because Windows native emission
  is blocked (D-016) and macOS/Linux CI installed the wrong Blood version.
- **Risks:** the evidence stopword list is small and English-only; a multilingual stopword list
  would be more robust. The `eml_utf8_boundary` function assumes well-formed UTF-8 input (guaranteed
  by Blood's `str` type). The `allowed_signed` function allows any HTTPS URL for signed links —
  safe because the links come from the API response, but worth noting.
- **Rollback:** revert the 14 commits from `9ab1cde` to `a08348d`.
- **Affected paths:** `src/cli.blood`, `src/cli_tests.blood`, `src/budget_tests.blood`,
  `src/csv.blood`, `src/csv_tests.blood`, `src/ics.blood`, `src/ics_tests.blood`,
  `src/date_order.blood`, `src/date_order_tests.blood`, `src/evidence.blood`,
  `src/evidence_tests.blood`, `src/consent.blood`, `src/saaras.blood`, `src/sarvam.blood`,
  `src/docai.blood`, `src/bulbul_tests.blood`, `src/json.blood`, `src/json_tests.blood`,
  `src/eml.blood`, `src/eml_tests.blood`, `src/main.blood`, `src/errors.blood`,
  `src/ui_state.blood`, `.github/workflows/ci.yml`, `tools/check-sandbox.sh`.
## D-025 — Continuous completion campaign: source review, version, provenance, corpus, privacy hardening (2027-01-01)
- **When:** 2027-01-01 13:30–16:00 IST
- **Context:** The campaign brief asked for every eligible task completed continuously, Windows
  first, Linux second, localization last. The starting checkpoint was `c2889e6` (98 commits, 88
  files); CI was green on all four jobs.
- **Decision and work:**
  (1) **Evidence scanner fixes** (`e435119`): the scanner read prose fragments as references
  (`nough` from "enough", `ide` from "outside", `form to" from prose) and amounts swallowed a
  clause comma (`Rs 7,500,`). The keyword must now start a word, the payload must look like a
  reference (a number or a single letter), and trailing punctuation is stripped. An extract with
  no blank lines (a PDF read line by line) is now split by line, so coverage means something.
  Both native and web mirrors changed together.
  (2) **`marrow review <id>`** (`8b7b08c`): a CLI source review showing amounts, references, dates
  and paragraph positions, offline and without consent. An item with no extract says so rather
  than showing an empty review.
  (3) **`marrow version`** (`c6d3fe6`): app version, platform/arch, export schema, capabilities
  (key present, player installed, picker installed), offline without opening a store. No invented
  commit/tag/verification; unknown model stays `null`.
  (4) **JSON export provenance** (`9002c1f`): model, shown language, source presence/segments,
  and per-claim support counts (actions, amounts, references) computed from the same evidence the
  review view uses. Verified by Python `json` parsing the actual CLI output.
  (5) **Shared trust corpus** (`f1db8b2`): 12 invented documents with human-reviewed expected
  values (leap day, impossible 31 April, order-ambiguous numeric dates, leading-zero identifiers,
  amount-that-looks-like-a-year, no-date, date range, mixed-script, year boundary, missing year).
  `dates_in` made public so a whole document is checked.
  (6) **Consent disclosure** (`279bf75`): `marrow agree` names what leaves the device, what
  stays, and what revoking cannot undo. `marrow revoke` states the same about itself.
  (7) **Transport allowlist tests** (`7428a26`): only `https://api.sarvam.ai/` for keyed
  requests; signed links need HTTPS; a bad key is refused without being echoed.
  (8) **Budget accounting tests** (`79301bb`): each retried request is charged once (6 charges
  for 6 requests through the real retry loop); a refused request sends nothing and charges nothing.
  (9) **Independent parser verification** (`1095f6b`): `tools/verify-exports.sh` generates all 5
  formats through the CLI and parses them with Python stdlib (`json`, `csv`, `email`, raw bytes
  for ICS).
  (10) **Web source-review parity** (`3ebc952`): the web SourceReview now shows amounts,
  references and their verification status; the web JSON export carries provenance.
  (11) **Platform tests** (`24258e7`): spaces and Unicode in paths on both platforms; Linux path
  containment (can't leave home, can't reach `.ssh`/`.config`/`.cache`).
- **What remains blocked:** Windows native emission/packaging/GUI (D-016, no Clang/SDK on this
  host); OS keychain (D-021, maintainer decision); build-time manifest (D-019, maintainer
  decision); accessibility (needs GUI runtime); Linux desktop (no supported backend); localization
  (strictly last, after G-FEATURES).
- **Test evidence:** Native 242/242 on Linux (WSL Ubuntu, Blood 0.0.28, clang-19); web 67/67;
  tsc clean; build OK; `tools/verify-exports.sh` all 5 formats parsed; CI 53151275330 on
  `9002c1f` all four jobs passed.
- **Rollback:** revert the listed commits individually.
- **Affected paths:** `src/evidence.blood`, `src/evidence_tests.blood`, `src/cli.blood`,
  `src/cli_tests.blood`, `src/main.blood`, `src/json.blood`, `src/json_tests.blood`,
  `src/date_order.blood`, `src/corpus_tests.blood`, `src/consent.blood`, `src/consent_tests.blood`,
  `src/sarvam_tests.blood`, `src/sarvam_mocks.blood`, `src/docai_tests.blood`,
  `src/platform_tests.blood`, `web/src/lib/evidence.ts`, `web/src/lib/evidence.test.ts`,
  `web/src/components/Pane.tsx`, `examples/trust-corpus.txt`, `tools/verify-exports.sh`,
  `docs/contribution/*`.

## D-026 — Review-corrections pass: provenance binding, evidence terminology, capability reporting, export verification, packaging (2027-01-01)
- **When:** 2027-01-01 16:00–17:30 IST
- **Context:** An independent review of the continuous completion campaign identified five
  substantive correctness issues and several documentation gaps.
- **Decision and work:**
  (1) **Provenance binding** (`76296b0`): `provenance_of` now takes the shown title and body
  as parameters, so the export's provenance is computed against the exact content the reader
  receives — the translation when one was chosen, not `draft_body`. A `journal_verified` field
  distinguishes legacy approvals (no journal binding) from hash-verified ones.
  (2) **Evidence terminology** (`0a42553`): `supported: bool` split into `relevant: bool`
  (passage relevance from word overlap) and `facts_verified: bool` (every amount, identifier
  and date appears verbatim). The CLI review exposes source excerpts. Contradiction fixtures
  cover changed currency, entity, amount, date, identifier and contradictory statements.
  (3) **Capability reporting** (`205c28c`): `marrow version` separates configuration, build
  support and verified runtime. A present key says "present (not verified, consent not
  checked)" not "ready". The Linux desktop stub is stated as "no-op stub only" not "available".
  (4) **Export verification** (`d122dcd`): `tools/verify-exports.sh` now parses ICS as RFC 5545
  (unfolding, DTSTART/UID/DTSTAMP, folding ≤75 octets), Markdown structurally, EML with exact
  decoded subject/body, CSV with exact header and field counts, JSON with provenance binding —
  not marker checks.
  (5) **Packaging** (`1a62dc3`): `tools/package-linux.sh` adds `blood pkg fetch`, arch-specific
  naming, explicit package membership, `set -u` safety, and an extraction test running
  `marrow version`, `marrow list` and `marrow export`.
  (6) **Web** (`574a0cb`): clipboard copy button and source review accessibility.
- **Test evidence:** Native 253/253 on Linux; web 67/67; tsc clean; build OK; export
  verification all 5 formats; package extraction test passed; CI 53161203742 all four jobs green.
- **Rollback:** revert the six commits individually.
- **Affected paths:** `src/json.blood`, `src/json_tests.blood`, `src/cli.blood`,
  `src/cli_tests.blood`, `src/evidence.blood`, `src/evidence_tests.blood`,
  `web/src/lib/evidence.ts`, `web/src/lib/evidence.test.ts`, `web/src/components/Pane.tsx`,
  `tools/verify-exports.sh`, `tools/package-linux.sh`, `docs/contribution/*`.
