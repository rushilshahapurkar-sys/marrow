# Blood 0.0.28 on native Windows — toolchain verification evidence (A1)

Recorded 2026-12-31 by the contribution campaign on the operator's Windows 11 x64 host.
Everything below was executed this stage; nothing is carried over from notes.

## Toolchain acquisition

- Source: the official Blood release `v0.0.28` on https://github.com/anomalyco/blood/releases
  (published 2026-12-30, commit `c3b7430d145ebedb7248e0b92a86780d14c8c211`, signed by GitHub).
- Archive: `blood-0.0.28-windows-x86_64.zip`, 123.4 MB.
- Checksum: computed `096ab95093b94792736121437f43f5eed7a240d14030196c126db79dd1f6aa0b`,
  expected (from the release's own `SHA256SUMS.txt`, downloaded from the same release):
  identical. **VERIFIED.**
- Extraction: plain `Expand-Archive` into `C:\Projects\blood-probe\tool` (user-writable, no
  installer, no PATH changes, no admin).
- `blood.exe --version`: `blood 0.0.28 (#905363dd, store vintage #b6a0044a)`.

## Native emission toolchain (clang + MSVC + SDK)

- Blood's native emission requires Clang 16+ and the Windows SDK/MSVC libraries.
- Present on the host before this stage: VS 2022 Build Tools (`VC\Tools\MSVC\14.44.35207`) and
  Windows SDK `10.0.26100.0`; **no clang** anywhere.
- `winget install LLVM.LLVM` failed: the MSI requires elevation and this shell is non-elevated
  (installer log: status 1603).
- Resolution without elevation: the official `LLVM-23.1.7-win64.msi` (from
  llvm-project release `llvmorg-23.1.7`, hash-verified by winget during the failed attempt and
  re-downloaded directly) was **administratively extracted** with `msiexec /a … /qn` into a
  user directory. `clang.exe --version`: `clang version 23.1.7 … Target: x86_64-pc-windows-msvc`.
  Nothing machine-global was changed; the compiler is located via `BLOOD_CC`.

## Probes (isolated directory `C:\Projects\blood-probe`, outside the Marrow repo)

| Probe | Result |
| --- | --- |
| `blood check` (fresh `blood new probe`) | ok, exit 0 |
| `blood run` (native emit + execution of "hello from probe") | **success on Windows x64**, exit 0 |
| SQLite (`bsqlite`), filesystem, TLS, GUI, audio | exercised through the real app instead: `blood check` over the full Marrow source passes; VM tests execute; sandbox script passes; emit blocked upstream (below) |

## Migration to 0.0.28 (scratch copy first, then the branch)

- `blood pkg update` after two manifest updates (`Grant.source`, `bsqlite` `.Random`): all deps
  pinned `refs/tags/v0.0.28`; `blood pkg lock` ok.
- `blood rewrite` is Linux/macOS-only ("requires Linux or macOS on a live filesystem"), so the
  migration was applied by hand, guided by `blood check --all-errors`:
  35 errors → 12 → 0. Categories fixed: `let mut` removal; `ui.app.Size` → `ui.Size`;
  `Grant.source`/caps; explicit `?` on `FsWrite.has_file`; `reconcile` failure clause;
  capability needs on `run_list/run_approve/run_undo`, `ui_state` paths and the window runner;
  test stubs and provides for the grown `Db` service; `tls`+`tls.awslc` deps with
  `tls.awslc.Sys`/`tls.awslc.Live` provided at root and `tls.Tls` needs on the HTTP layers.
- Full native verification on the migrated branch (Windows host):
  - `blood check --all-errors`: **0 errors**.
  - `blood test --engine vm`: **executed 28, passed 28, failed 0, check-refusals 0** (the VM
    engine refuses host-effect tests by design).
  - `tools/check-sandbox.sh`: **10/10 ok** — the compiler refuses `FsWrite` in the drafter and
    the Pulse/Sarvam clients, `std.sys.Fs` stays in `files/main/db/playback`, and program starts
    stay in `playback/platform` (script updated for 0.0.28's shared package store).

## Upstream blocker (native emit of the app on Windows)

- `blood build --target windows-x64` and native `blood test` refuse every TU that reaches
  `ui.desktop`'s `win/desktop_win.c`: `inline assembly keyword __asm__ is not allowed on MSVC x86
  targets`.
- The file itself contains no asm. Root cause: the TU includes `<windows.h>`, which pulls
  `<intrin.h>` and thereby **clang's own bundled `ia32intrin.h`**, whose `hreset`, `pconfig` and
  `enclu` intrinsics are implemented with GCC-style `__asm__` even on MSVC targets (preprocessed
  lines 138207, 169713, 169727). Blood's emission scan rejects the preprocessed TU.
- Verified independently: the same clang compiles `desktop_win.c` directly, exit 0.
- On Linux the package compiles `desktop_stub.c` (no-op), which is why upstream's Linux CI is
  unaffected and why the Ubuntu/macOS jobs in `ci.yml` run the full native suite.
- Status: **upstream toolchain bug** (D-016); no workaround was invented (no unsupported MinGW
  target, no store patching). Windows packaging waits for upstream or a maintainer decision.

## CI run references

- Run `52820304783` (fork, push of the pre-migration branch): queued at every poll during A0/A1;
  results to be appended to the A0 report when it completes.
- The branch's new commits (migration, CI job) have not been pushed (A1 forbids pushes); their CI
  evidence arrives at the next authorized publication.

## Environment note

The host's system drive had ~0.6 GB free at stage start (474 GB used); the toolchain work stayed
within ~3 GB by deleting the downloaded MSI/zip after use. Disk space is an operator constraint
for further native builds.
