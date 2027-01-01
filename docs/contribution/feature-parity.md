# Marrow feature parity — F01–F14

Reconciled 2027-01-01 16:30 IST for the review-corrections pass. Legend: ✅ implemented and
verified · ◐ partial (named gap) · ✖ missing · ? compile-claimed only, runtime unverified.
Proof kinds: `tracked` (verified from the committed build), `scratch` (verified through the
local vendored-desktop vehicle, not a distribution path), `VM` (Blood's VM engine, Windows host),
`CI` (GitHub Actions, all four jobs), `mock`,
`INDEPENDENT-PARSE` (Python stdlib parser — `json`, `csv`, `email` — decoded actual serialized bytes),
`STRUCTURAL-ASSERT` (custom code asserting format structure — ICS RFC 5545 unfolding, MD heading/list),
`NATIVE-LINUX` (actual native runtime on WSL Ubuntu + Blood 0.0.28 + clang-19).

| ID | Web | Windows native | Linux native | macOS native | Proof | Remaining gap |
| --- | --- | --- | --- | --- | --- | --- |
| F01 capture | ✅ limits, coverage data, consent gate | ✅ CLI capture; GUI capture | ✅ same | ✅ same | tracked + scratch | GUI capture unexercised on Windows (no packaged build; D-016) |
| F02 extraction & source | ✅ source review separates passage relevance from fact verification; shows amounts, references, source excerpts; provenance in JSON bound to shown content | ✅ `marrow review <id>` CLI: source excerpts, amounts, references, dates, relevant vs facts_verified | ✅ same | ✅ same | tracked (web) + NATIVE-LINUX 253/253 | GUI review (D-016-blocked) |
| F03 fact verification | ✅ dates (calendar), per-claim verification (amounts, identifiers verbatim); contradiction fixtures | ✅ shared corpus (12 invented documents); evidence model separates relevance from verification | ✅ same | ✅ same | tracked (web) + NATIVE-LINUX 253/253 + ARTIFACT-PARSE | Entity matching beyond keyword; currency qualifiers |
| F04 draft/refine | ✅ | ✅ plan enum; revision CAS | ✅ | ✅ | scratch native runtime | |
| F05 review/approval | ✅ approval locks item; source review shows amounts, references, excerpts; JSON carries provenance bound to shown content with journal_verified flag | ✅ journal, idempotent approve, race-safe, snapshot binding; provenance bound to shown translation, not draft_body | ✅ | ✅ | scratch native runtime + NATIVE-LINUX | Journal states in GUI (D-016-blocked) |
| F06 translation/TTS/STT | ✅ | ◐ unverified runtime | ◐ | ◐ | — | Needs packaged build + controlled fixtures |
| F07 file actions/Pulse | ✅-as-simulation (labeled) | ✅ review-default, no-delete, junction refused, identity undo | ✅ | ✅ | scratch native runtime | Pulse opt-in copy review; UNC/cloud paths |
| F08 calendar | ✅ .ics (no reminders, clear dates only) | ✅ `ics.blood` serializer + tests, `marrow export <id> ics`; 75-octet folding, action-keyed UID | ✅ same | ✅ same | tracked (web) + NATIVE-LINUX + STRUCTURAL-ASSERT (RFC 5545 unfolding, UID, DTSTAMP, folding) | GUI export (D-016-blocked) |
| F09 checklist/data | ✅ md/csv/json (+ provenance in JSON bound to shown content) | ✅ `md/csv/json.blood` + tests, `marrow export <id> md\|csv\|json`; JSON provenance: model, source, relevant/facts_verified counts, journal_verified | ✅ same | ✅ same | tracked (web) + NATIVE-LINUX + INDEPENDENT-PARSE (json/csv) + STRUCTURAL-ASSERT (md) | GUI export (D-016-blocked) |
| F10 email | ✅ mailto + .eml + clipboard copy button | ✅ `eml.blood` RFC 5322: base64 body, RFC 2047 subject, injection-proof, `marrow export <id> eml` | ✅ same | ✅ same | tracked (web) + NATIVE-LINUX + INDEPENDENT-PARSE (email: exact decoded subject/body) | GUI export (D-016-blocked) |
| F11 privacy | ✅ consent + revocation (fail closed), disclosure of what is sent/stays/cannot-undo, provenance in export | ✅ consent gate compile-enforced; `marrow agree\|revoke\|forget all`; budget charged per attempted request (tested); transport allowlist tested | ✅ same | ✅ same | tracked (web) + NATIVE-LINUX 253/253 | GUI consent toggle (D-016-blocked); OS keychain (D-021) |
| F12 UX & a11y | ◐ WebGL fallback; clipboard button; source review accessibility; deep QA pending | ? GUI unexercised on Windows | ? | ✅-ish | — | Browser automation for clipboard; DPI, keyboard, high-contrast (§9) |
| F13 reliability | ✅ budgets/guards; shared corpus (12 invented documents); contradiction fixtures | ✅ journal/recovery verified; 256 native tests; sandbox + build pass; export verification: JSON/CSV/EML by independent stdlib parsers, ICS/MD by custom structural assertions | ✅ CI green | ✅ CI green | NATIVE-LINUX + CI + INDEPENDENT-PARSE + STRUCTURAL-ASSERT | kill -9 failpoints on packaged build |
| F14 provenance | ✅ provenance.ts + JSON field with model, source, relevant/facts_verified, journal_verified | ✅ `marrow version`: app/platform/arch, config/build/runtime separated, desktop stub stated honestly; JSON export provenance bound to shown content | ✅ same | ✅ same | NATIVE-LINUX + ARTIFACT-PARSE | Build-time manifest/commit (D-019); package manifest (§12) |

## What changed in the review-corrections pass

- **F02/F03**: evidence model now separates passage relevance (word overlap) from fact
  verification (amounts, dates, identifiers verbatim). A relevant action with a wrong amount
  is no longer marked "the source covers this". The CLI review exposes source excerpts, not
  just paragraph numbers. Contradiction fixtures cover changed currency, entity, amount, date,
  identifier and contradictory statements.
- **F05**: provenance is now computed against the shown (translated) content, not the original
  draft body. Legacy approvals without a journal binding report `journal_verified: false` rather
  than implying equivalence.
- **F10**: clipboard copy button added to the web exports menu.
- **F12**: source review accessibility improved (amber warning for unverified claims).
- **F14**: `marrow version` now separates configuration, build support and verified runtime. A
  present key does not imply consent, connectivity or validity. The Linux desktop stub is stated
  as "no-op stub only" rather than "available".

## Verification levels distinguished

- **Implementation**: code is committed and `blood check` passes on Windows.
- **Native execution (Linux)**: `blood test` 256/256 on WSL Ubuntu with clang-19. This is
  shared-core evidence, not Windows or macOS evidence.
- **Windows VM execution**: `blood test --engine vm` passes (host-effect tests refused by design).
- **Actual desktop availability**: none. The desktop GUI is a no-op stub on Linux/macOS and
  blocked by D-016 on Windows. No platform has a verified real desktop window.
- **Packaging**: `tools/package-linux.sh` builds, packages and extracts a CLI-only tarball with
  a manifest. Source is extracted via `git archive` (tracked-only). The extraction test seeds
  a synthetic store, approves an item, exports JSON (parsed by Python's `json`) and runs a
  source review. This is not a signed release.
- **Release qualification**: not achieved. Signing, publisher identity and build-time manifest
  are maintainer decisions (D-019).
- **Export verification**: JSON, CSV and EML are parsed by Python stdlib libraries (`json`,
  `csv`, `email`) — independent parsers that would reject malformed input. ICS and Markdown
  are checked by custom structural assertions (RFC 5545 unfolding, heading/list presence) —
  not by independent parser libraries. The distinction is stated in `tools/verify-exports.sh`.

## CI evidence

| Run | SHA | Result |
|---|---|---|
| 53176778429 | `73a151f` | all four jobs executed and passed: Web (10 steps), macOS (13 steps), Ubuntu (13 steps), Windows (8 steps) |
| 53161203742 | `59fab55` | all four jobs green (verified baseline) |

## Owner decisions still required

- D-011: platform TLS transport (step 2)
- D-012: handle-based sandbox primitives
- D-016: Windows native emission (upstream Blood scan)
- D-019: build-time manifest identity
- D-021: OS keychain for credential storage
- LICENSE: absent, nothing licensing-related done
- Localization: not begun (strictly last, after Windows and Linux feature gates)
