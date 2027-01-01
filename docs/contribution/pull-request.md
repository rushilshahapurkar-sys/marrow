# Draft pull request text

Target: `rushilshahapurkar-sys/marrow` `main` ← `PrathamKapoor/marrow` `contrib/marrow-trust-and-actions`
(mark as **Draft**). Title:

## Trust, evidence, source review and cross-platform feature completeness

An independent contribution strengthening Marrow's trust, evidence and approved-export
story without changing its architecture, design identity or product voice. No new
dependencies in web or native, no prompt changes, no product decisions made for you.
Every fix is its own commit with a focused offline test, and `docs/contribution/` carries
the decision log, the as-built flow map, the closure ledger, the feature-parity matrix and
a restartable handoff.

**What this adds and fixes (each with its commit and repro in the docs):**

- **Source review (`marrow review <id>`):** a reader can now check a draft against its own
  document before approving — offline, without consent, without a key. Each action line
  shows whether its words are covered, the paragraph positions that cover them, whether
  each amount appears verbatim in the source, and its date only when that date is certain.
  An invented amount or reference is marked "not in source". The evidence scanner no longer
  reads prose fragments as references (`nough`, `ide`, `form to`), and an extract with no
  blank lines is split by line so coverage means something.
- **Version (`marrow version`):** reports the app version, platform and architecture, the
  JSON export schema, and which capabilities actually work on this machine — offline, without
  opening a store. No invented commit, tag or verification; an unknown model stays unknown.
- **Provenance in JSON export:** every `.json` export now carries where the words came from
  (the recorded model, or `null` when none), whether a source document was kept and how many
  passages it divides into, and how many of the draft's actions, amounts and references the
  source actually supports — computed from the same evidence the review view uses, so the
  file cannot disagree with the screen.
- **Consent disclosure:** `marrow agree` now says what leaves the device (document text,
  prompt, recording), what stays (queue, extract, drafts, translations, exports), and what
  revoking cannot undo (already-sent data cannot be recalled). `marrow revoke` states the
  same about itself.
- **Budget accounting (tested):** each retried provider request is charged exactly once, and
  a request the allowance refuses is charged nothing and sends nothing — proven with a
  counting budget layer against the real retry loop.
- **Transport allowlist (tested):** only `https://api.sarvam.ai/` is allowed for keyed
  requests; signed batch links require HTTPS; a key that cannot be a header value is refused
  without being echoed in the error.
- **Shared trust corpus:** 12 invented documents (a leap day, an impossible 31 April,
  order-ambiguous numeric dates, a consumer number with leading zeros, an amount that looks
  like a year, the same facts in Marathi and English, a year boundary, a circular with no
  year) with human-reviewed expected values, checked against the date reader on both
  implementations.
- **Independent parser verification:** all 5 export formats (JSON, CSV, EML, ICS, MD) are
  generated through the actual CLI and parsed by Python's stdlib — `json`, `csv`, `email`
  and raw byte inspection for ICS — asserting decoded content and not just byte shape.
- **Web source-review parity:** the web source review now shows amounts, references and
  their verification status alongside the support verdict, and the web JSON export carries
  provenance.
- **Earlier P0 fixes (preserved):** approval journal with crash recovery and snapshot
  binding; bulk-forget refuses unreadable recovery state and erases in one transaction;
  date certainty explicit — no guessed civil date in any export; ICS 75-octet folding and
  action-keyed UIDs; export distinguishes "nothing to carry" from "cannot export"; web
  budgets, guards, input validation, provider contracts, coverage data, log redaction and
  CI.

**What the review-corrections pass fixed:**
- Provenance is now computed against the shown translation, not the original draft body, so an
  original-language match cannot read as proof of translation accuracy. Legacy approvals without
  a journal binding report `journal_verified: false`.
- Evidence separates passage relevance (word overlap) from fact verification (amounts, dates,
  identifiers verbatim). A relevant action with a wrong amount, a wrong date or a wrong
  reference is no longer marked verified. The CLI review exposes source excerpts, not just
  paragraph numbers. `dates_verified` checks each certain date in the draft against the source.
- `marrow version` separates configuration, build support and verified runtime. A present key
  does not imply consent, connectivity or validity. The Linux desktop stub is stated as
  "no-op stub only" rather than "available".
- Export verification distinguishes independent parser verification (JSON by `json`, CSV by
  `csv`, EML by `email` — Python stdlib libraries that reject malformed input) from custom
  structural assertions (ICS RFC 5545 unfolding and property checks, Markdown heading/list
  structure). The distinction is stated in the script, not hidden.
- Linux packaging uses `git archive` for tracked-only source (untracked files cannot enter),
  `blood pkg fetch` for dependencies, and an extraction test that seeds a synthetic store,
  approves an item, exports JSON (parsed by Python's `json`) and runs a source review.
  Export failures are fatal, not ignored.
- Web: clipboard copy button added; source review accessibility improved.

**Not done on purpose (each with its reason in `docs/contribution/decisions.md` and
`feature-parity.md`):** platform TLS transport and handle-based sandbox primitives (owner
decisions D-011/D-012); OS keychain (D-021, needs maintainer choice of approach); build-time
manifest identity (D-019, needs maintainer decision on what to record); Windows native
emission and packaging (D-016, upstream Blood scan refuses the desktop package on MSVC);
GUI review/export/settings/audio (D-016-blocked); accessibility verification (needs GUI
runtime); localization (strictly last, after the feature gate); LICENSE; signed release;
shared rate store; bilingual study. `git log --oneline upstream/main..HEAD` shows every
commit separately; nothing is squashed.

**Verification.** Web: 71/71 offline tests (no network, no secrets), `tsc --noEmit` clean,
production build clean on Node 24. Native: `blood check` clean on Windows and Linux;
`blood test` 256/256 on Linux (WSL Ubuntu, Blood 0.0.28, clang-19); `tools/check-sandbox.sh`
all green; `blood build` OK. Export verification: JSON/CSV/EML by independent Python stdlib
parsers; ICS/MD by custom structural assertions. Package verification: `git archive` source,
extraction test with real export and review. CI run 53176778429 on `73a151f` (final SHA):
all four jobs green — Web, macOS, Ubuntu, Windows all executed and passed. No live provider
call was made at any point; everything is offline or mock.

**How to reproduce key local-only journeys from a fresh clone:**

```sh
git clone --branch contrib/marrow-trust-and-actions https://github.com/PrathamKapoor/marrow.git
cd marrow
# Native (Linux/WSL with clang-19):
BLOOD_CC=clang-19 blood check && BLOOD_CC=clang-19 blood test && BLOOD_CC=clang-19 blood build
sh examples/seed-demo.sh
MARROW_HOME="$HOME/Marrow Demo" ./marrow list
MARROW_HOME="$HOME/Marrow Demo" ./marrow review 3    # source review
MARROW_HOME="$HOME/Marrow Demo" ./marrow approve 3
MARROW_HOME="$HOME/Marrow Demo" ./marrow export 3 json # carries provenance
MARROW_HOME="$HOME/Marrow Demo" ./marrow version       # build and capabilities
# Independent parser verification:
BLOOD_CC=clang-19 sh tools/verify-exports.sh
# Web:
cd web && npm ci && npm test && npx tsc --noEmit && npm run build
```

---

Compare URL:
https://github.com/rushilshahapurkar-sys/marrow/compare/main...PrathamKapoor:marrow:contrib/marrow-trust-and-actions

Once authorized, open as draft:

```sh
gh pr create --repo rushilshahapurkar-sys/marrow --draft \
  --base main --head PrathamKapoor:contrib/marrow-trust-and-actions \
  --title "Trust, evidence, source review and cross-platform feature completeness" \
  --body-file docs/contribution/pull-request.md
```
