# Marrow audit closure ledger

> **A1 status (2026-12-31, Blood 0.0.28 on native Windows).** The compiler migration to 0.0.28 is
> verified: official windows-x86_64 archive (SHA-256 096ab95093b94792736121437f43f5eed7a240d14030196c126db79dd1f6aa0b,
> checked against the release's SHA256SUMS.txt), clang 23.1.7 extracted non-elevated, `blood check`
> passes with zero errors on the full source, `blood test --engine vm` executes 28/28 tests with
> zero failures and zero check-refusals, and `tools/check-sandbox.sh` passes all ten capability
> assertions on Windows. **Native emit of the app and its native test binaries is blocked by an
> upstream Blood limitation:** `ui.desktop`'s `win/desktop_win.c` TU is refused because clang's own
> bundled `ia32intrin.h` (reached via `<windows.h>` -> `<intrin.h>`) contains GCC-style `__asm__`
> (`hreset`, `pconfig`, `enclu`), which Blood's emission scan rejects on MSVC x86 targets; verified
> by compiling the TU directly with the same clang (exit 0). Full native test execution therefore
> rides the Ubuntu/macOS CI jobs, whose `ui.desktop` path is the no-op `desktop_stub.c`. Linux-first
> remains the shipping story until upstream accepts such TUs on Windows.

Contributor working ledger for the 39 audited findings.
Contributor working ledger for the 39 audited findings. Baseline inspected at upstream
`main` = `407366964aad54075a6d1f10c5108ca81fb1c640` ("feat: port to Linux and add CI"),
two commits after the historical audit snapshot `d0b98090925502f82e73ca9d8282b3c80071801c`.

Legend — proof level: `source` (read at this commit), `repro` (failing test reproduces it),
`mock` (mock/spy replay), `actual` (ran against the real thing), `blocked` (host cannot run it),
`fixed` (upstream fixed it, verified by passing regression). A fix is CLOSED only after
reproducible verification; never inflate.

Environment at baseline: Windows 11 host (PowerShell 7, `win32`), git 2.55.0.windows.2,
Node v24.19.0, npm 12.0.2, `gh` CLI **not installed**, Blood 0.0.20 **not installable** on this
host (no official Windows archive; experimental source-build only). Native runtime evidence is
therefore `blocked` locally and covered by upstream CI (macos-latest, ubuntu-latest).

## Baseline verification (M00)

| Check | Command | Result |
| --- | --- | --- |
| Clone + remotes | `git clone`, `git remote rename origin upstream` | upstream = rushilshahapurkar-sys/marrow, default branch `main` (`git ls-remote --symref`) |
| Contribution branch | `git switch -c contrib/marrow-trust-and-actions upstream/main` | clean tree at `4073669` |
| Web install | `npm ci` (web/) | 56 packages, 0 vulnerabilities (2026-12-30) |
| Web tests | `npm test` | 14/14 pass |
| Web typecheck | `npx tsc --noEmit` | clean |
| Web build | `npm run build` | Next.js 16.5.3 production build OK (9 routes) |
| npm audit | `npm audit` | 0 known vulnerabilities (report date 2026-12-30; not proof of security) |
| Native install | `blood --version` | BLOCKED: no compiler on Windows host |
| Native tests | `blood test` / `blood check` / `bash tools/check-sandbox.sh` | BLOCKED locally; CI runs them on macOS/Linux per `.github/workflows/ci.yml` (contents: read, pinned installer) |
| Browser baseline | viewport screenshots 320–1920 | BLOCKED locally this milestone (no browser automation configured yet); scheduled in M04 |

## 39-ID closure matrix (updated after M01, 2026-12-30 23:45 IST)

Commits referenced below are on `contrib/marrow-trust-and-actions`. Web fixes are verified by the
local suite (39 tests pass, typecheck and build clean at `54a636b`); native fixes compile and run
only in CI (macOS/Linux) — proof level `source + CI-pending` until the draft PR's checks run.

| ID | Sev | Status | Evidence / commit |
| --- | --- | --- | --- |
| XLAT-01 | P0 | CLOSED (web) | `2d99b27` — budget + batched fallback; repro `translate.test.ts`: 6,000-char mispaired replay ends at 25 calls, peak 3, ceiling 50/3; exhausted budget refuses with 429 and no fabricated text. Native translate has no per-line fallback (`source`). |
| NATIVE-CRASH-SQL | P0 | IMPLEMENTED-PARTIALLY-VERIFIED | `6f39ca2` journal + `b5d2b4d` staged effect and reconciliation: the intent row lands in the same transaction as approval, the effect is staged and verified before it is marked applied, `approve` finishes an interrupted approval instead of refusing, and `list` reconciles on startup. Deterministic crash-window simulations in `executor_tests` (intent-only, effect-only, occupied destination); process-kill/kill -9 failpoints remain owner-run or CI-run (host blocked). |
| TLS-01 | P0 | PARTIAL | `1d968c3` allowlist verified by check; A1 migrated the transport to Blood 0.0.28's `tls.awslc` backend (AWS-LC, TLS 1.3) with the capability wiring compiler-verified on Windows; still flagged unaudited upstream — D-011 stays an owner decision. |
| DATE-01 | P1 | CLOSED (web) | `bf41397` — ISO and day-first numeric dates parse with calendar validation; repro `lib.test.ts`. |
| DATE-02 | P1 | CLOSED (web) | `bf41397` — both chores of "22 and 23 January" are kept in reading order; the old expectation enshrining the defect was corrected. |
| DATE-03 | P2 | CLOSED (web) | `bf41397` — 31 February and non-leap 29 February are refused; ambiguous numeric forms are marked `guess` and never drive sorting, obligations or exports. |
| DATE-04 | P1 | CLOSED (web) | `bf41397` — a dated list with one item is checked against the document. |
| DATE-05 | P1 | CLOSED (web) | `bf41397` — coverage is per sentence (`heldBy`); repro "two chores on one day are held apart". |
| DATE-06 | P1 | CLOSED (web) | `bf41397` — draft dates the document never names are listed under "Dates to check". |
| DATE-07 | P1 | CLOSED (web) | `bf41397` — missed sentences return as Markdown quotations with leading marks stripped; repro with an injected instruction. |
| DOC-01 | P1 | CLOSED (web) | `24d332c` - the partial flag travels through the ready event as data and the queue note says some pages could not be read; repro in `steps.test.ts`. Native keeps its text note (unchanged behaviour). |
| DOC-02 | P1 | OPEN | M06c. |
| GUARD-02 | P1 | PARTIAL | `19f0d76` trusted identity (x-real-ip on Vercel, labelled local elsewhere); `ff1157b` weighted daily budget (1,200 units) + `MARROW_SHARED_LIMIT=required` fail-closed switch; a real shared store remains owner configuration → MITIGATED until wired. |
| LANG-01 | P1 | OPEN | the Devanagari ⇒ hi-IN shortcut stands on both sides; a detection-confidence model or user override needs a product decision. |
| LIVE-01 | P1 | PARTIAL | gate hardening `31e2560`/`163ee34` makes unasked moves rarer; a full copy review of Pulse's UI claims against behaviour is pending. |
| LIVE-02 | P1 | OPEN | no semantic/entity alignment validation on translation output. |
| NATIVE-AUTO-SYMLINK | P1 | MITIGATED-PARTIAL | resolve-then-check at `files.blood:91-111`; TOCTOU remains for M02b. |
| NATIVE-RACE-01 | P1 | IMPLEMENTED-UNVERIFIED | `6f39ca2` — approvals are bound to the item revision the reader saw; a refinement, translation or language change between read and approve fails with `Stale` instead of writing unseen words; the journal also carries the exact content hash. |
| NATIVE-RACE-02 | P1 | PARTIAL | claim-then-rename prevents overwrite and `make_move` re-checks the source identity at effect time; the handle-based close of the rename window needs platform primitives (D-012). |
| NATIVE-UNDO-IDENTITY | P1 | IMPLEMENTED-UNVERIFIED | `e2b7383` — undo compares the file at the destination with the identity recorded in the move's journal entry; a replaced or edited file is `UndoConflict`, both files untouched. Old stores keep the guarded replay. |
| PRISM-01 | P1 | web CLOSED-VERIFIED; native IMPLEMENTED-UNVERIFIED | web `31e2560`: sum-to-one (±0.02) + 0.2 margin, malformed distributions go to review (0.99/0.99/0.99 repro in `lib.test.ts`); native `163ee34` mirrors it with a test. |
| PRIV-01 | P1 | PARTIAL | provider error bodies no longer reach the log whole (`15200c2`); consent/retention documentation and the extract-retention decision remain owner work. |
| REL-01 | P1 | PARTIAL | owner-dependent release work. M06b. |
| TRUNC-01 | P1 | CLOSED (web) | `24d332c` - the ready event carries kept and total for the 24,000-character clip and the queue note says the rest was not used. |
| XLAT-02 | P1 | OPEN | no numeric/entity alignment validation on translated drafts; needs the semantic study first (owner-scale). |
| CLIENT-01 | P2 | CLOSED (web) | `bc25ca2` — `parseRunEvent` schema, actionable failure, caller AbortSignal; repro `steps.test.ts`. |
| GUARD-01 | P2 | CLOSED (web) | `19f0d76` — configured-origin compare (scheme+host+port), Host header untrusted; repro in `lib.test.ts`. |
| GUARD-03 | P2 | CLOSED (web) | `ed5f193` — bounded stream readers for JSON and multipart bodies; repro `body.test.ts`. |
| LIVE-03 | P2 | CLOSED (web) | `38b770a` - a WebGL2 probe precedes the shader; without it the same colour ramps render as a still CSS gradient. |
| MODEL-01 | P2 | PARTIAL | web CLOSED `1b1f6d7` (shape enum); native validates action (`drafter.blood:220-222`) but still treats any non-"list" shape as prose — native shape check pending. |
| MODEL-02 | P2 | web CLOSED-VERIFIED; native IMPLEMENTED-UNVERIFIED | web `2fef9c9`; native `3d38a2c` (`require_finished` in `decode_reply`, streams unchanged, test added). |
| PDF-01 | P2 | CLOSED (web) | `4771839` — structural page count (stream-skipping scan, declared `/Count` wins), encrypted refused, uncountable PDFs bounded by size, image magic-byte sniff + 40 MP budget; repro `inspect.test.ts`. Native reads whole files offline (`source`). |
| REL-02 | P2 | OPEN | M06b. |
| REL-03 | P2 | PARTIAL | a web job now runs install/test/typecheck/build on every push and PR (`b9ca84c`); the Blood matrix stays macOS/Linux; Windows and LICENSE remain documented owner decisions. |
| TTS-01 | P2 | web CLOSED-VERIFIED; native IMPLEMENTED-UNVERIFIED | web `54a636b` (`soundWav`: chunk walk, declared sizes, playable fmt; 12-byte header repro); native `b860d59` mirrors with updated voice test. |
| TXT-01 | P2 | PARTIAL | canonical markers restored; M03c adds invariant tests. |
| UX-01 | P2 | PARTIAL | upstream labels verified; workspace samples still lack explicit made-up-origin labels. |
| UX-02 | P2 | VERIFY | not assessed in depth in this campaign; needs browser review. |
| UX-03 | P2 | OPEN | no automated viewport/keyboard/reduced-motion/a11y tests; browser automation unavailable on this host, and the choice of runner (Playwright vs. component tests) is a maintainer question. |

## Environment-blocked items (owner prerequisites)

- Native macOS process-kill/recovery, GUI, installer and Apple Silicon paths: need a Mac.
- Blood 0.0.20 on Windows: experimental source build only; not installed here. CI covers macOS/Linux.
- Signed/notarized release, LICENSE choice, provider spend ceiling configuration, live smoke tests,
  bilingual semantic study: maintainer/owner decisions (tracked in decisions.md).

## A1 continuation appendix (2026-12-31)

- **D-016 resolved:** the Windows emit blocker is Blood's dependency-C source-trust scanning (asm
  keyword scan on MSVC targets + include-escape refusing clang resource headers), applied only to
  registry-sourced packages; identical C builds and runs as root/workspace C. Minimal repro and
  exact failing command recorded in `decisions.md` D-016. A scratch-only vendored-desktop build of
  the real app was produced and driven natively on Windows (not committed): see D-016's
  verification list and `C:\Projects\blood-probe\verify-native.ps1` (17/17) plus the junction case.
- **Native runtime results (Windows, `marrow.exe` from the scratch vehicle):** fresh-store SQLite
  creation/migration; offline seed; crash-recovery reconcile completing a planted interrupted
  approval; approve/move (no-clobber); identity-verified undo; draft approval; concurrent approve
  race with exactly one winner and no duplicate effects (loser's `BadRow` reporting defect recorded
  for A2); skip; junction-to-outside-home refused with both trees intact.
- **CI run 52820304783 collected:** web job SUCCESS; ubuntu native failed at `blood check` on the
  pre-A1 code with a missing provenance receipt (workflow gap, fixed by `blood pkg fetch` steps);
  macOS cancelled. D-017 updated.
## A2 appendix (2026-12-31)

Feature work landed (web, all with regressions in the tracked suite, 62/62 at commit `44daac5`):

- **F02/F05 source review:** `evidence.ts` data contract (per-action segments, honest
  supported/unverified statuses, clear dates, written amounts with verbatim verification,
  identifiers) + the pane's "Check against the source" disclosure with the full extract in
  reading order and the reading-coverage note. Evidence compares the draft's original language,
  so a translation can never fake a match. Commits `78def13`, `fc52b0c`, `743daff`.
- **F03 verification:** amount verbatim checks (invented amounts flagged), identifier extraction
  (Form B, A/c, receipts), joining the existing date coverage. Commit `743daff`.
- **F09/F10 exports:** CSV formula-injection guard; `.eml` drafts (RFC 5322, base64 body,
  RFC 2047 subject, header-injection proof, 76-octet folding); mailto retained. Commit `6661d9f`.
- **F14 provenance:** `provenance.ts` (build identity, reading method, checks that ran with
  computed counts, coverage facts, refinement count, approval state) carried in JSON exports.
  Commit `d8a4c11`.
- **F11 consent:** consent line + revocation (fail-closed captures), per-item deletion from the
  pane. Commit `44daac5`.
- **Native safety (commit `dae8f82`):** the concurrent-approval race fixed - the losing caller now
  receives `NotPending` (both the `.Applying` and settled-entry interleavings), the verified
  effect stands, and no duplicate effect or broken row is possible; regressions added.

Still open after A2 (owner decisions or later stages, recorded in the parity matrix):

- Native source-review UI, native exports, native consent/deletion (`marrow forget`), OS keychain
  storage - Blood work for the native milestones.
- The narrow `.Intent` race window (late caller may complete an in-flight approval and report
  success; the hash-verified no-clobber publish keeps exactly one effect) - documented, not closed.
- Human bilingual evaluation (gates LANG-01/XLAT-02/LIVE-02), DOC-02 corpus, LICENSE, shared rate
  store, REL-01/REL-02, UX-02/UX-03 deep QA.

## A3 native recovery appendix (2027-01-01)

The first CI run on the published fork (`53091933122`, commit `5bb0720`) revealed 17 native test
failures on macOS/Linux. All 17 were VM-refused tests that had never been tested — not "VM-passed,
native-failed" as the prior handoff incorrectly claimed. Fixed individually with regression coverage:

| Finding | Root cause | Fix commit |
| --- | --- | --- |
| Bulk-forget destroys unresolved journals | `run_forget_all` deleted the DB without checking `journal_open_all()` | `9ab1cde` |
| Budget `calls_left == 1` after 2 charges | `FixedBudget(2,3)` allows exactly 2 calls; test expected 3 | `3fbb3e2` |
| CSV missing CRLF between header and row | `comma = if rows > 0 { "\r\n" } else { "" }` — first row had no separator | `8816f85` |
| CSV formula-guard assertion wrong | Input contains quotes → `csv_cell` correctly CSV-quotes; test expected no quoting | `9720cc9` |
| CSV Unicode test used unparseable Marathi date | `date_key` only reads English months; Marathi date → NO_DATE → line skipped | `9720cc9` |
| ICS colon escaping in TEXT values | RFC 5545 §3.3.11 does not escape colons; test expected `\:` | `db168fe` |
| ICS numeric dates not parsed | `dates_in` only matched English month names; `29/02/2028` → NO_DATE | `2c15bc3` |
| ICS DTSTAMP not RFC 5545 format | `${now_unix}Z` instead of `YYYYMMDDTHHMMSSZ` | `cd31bff` |
| ICS UID not stable across documents | `key-made` not unique across documents; now `blake3(title+body)-key-made` | `cd31bff` |
| Evidence Unicode corrupted | `ev_strip_tags` iterated bytes not scalars; multi-byte chars split | `8b119d2` |
| Evidence keyword matching case-sensitive | `ev_word_at` lowercased keyword but not text; "Rs" ≠ "rs" | `8b119d2` |
| Evidence date in unrelated paragraph supports action | `ev_dated_in` checked any segment; now requires ≥2 content-word overlap | `4c4b48f` |
| Consent `agree_to` fails on fresh dir | `std.sys.write_text` without `make_dir_all` | `bcd48ca` |
| Saaras batch signed-link URLs rejected | `allowed()` only permits `api.sarvam.ai`; signed links are `files.example` | `2a899c7` |
| Bulbul base64 WAV fixture invalid | fmt chunk size 4 (needs ≥16), bits_per_sample 1 (needs 16) | `5bb0720` |
| JSON missing control-char escaping | `json_str` only escaped `\`, `"`, `\n`; not `\t`, `\r`, `\b`, `\f`, U+0000-U+001F | `8d57007` |
| EML subject splits multi-byte chars | Base64 chunked at fixed char counts, not UTF-8 boundaries | `a796a4f` |

Additional hardening: CLI no-data diagnostics to stderr (`a08348d`); CI Windows VM fails if no
meaningful tests execute (`a08348d`); sandbox check allows `std.sys.Fs` in `cli` and `consent`
(`112186c`). Native Linux (WSL Ubuntu + Blood 0.0.28 + Clang 19): 179/179 passed; `blood check` 0
errors; `tools/check-sandbox.sh` all green; `blood build` OK. Web 62/62 + tsc clean. Windows VM
45/45. Independently verified: Python `csv.reader`, `json.loads`, `base64.b64decode` on generated
artifacts.