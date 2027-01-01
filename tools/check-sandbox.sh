#!/bin/sh
# Proves the compiler refuses a drafter, a Pulse or a Sarvam client that changes files. `blood test` can't hold code that must
# not compile, so this checks a throwaway copy of the app with a forbidden function added.
set -eu
blood="${BLOOD:-$HOME/.blood/bin/blood}"
# A Blood built from source, the only kind on Windows, is on PATH instead.
[ -x "$blood" ] || blood=$(command -v blood) || { echo "FAIL: blood not found; set BLOOD to its path"; exit 1; }
app=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cp -R "$app/package.blood" "$app/package.lock" "$app/src" "$tmp/"
cd "$tmp"
# Packages resolve from the compiler's shared store; `blood check` refuses nothing about location.

# The compiler checks what a function may use. This checks which file uses it.
only_in() {
    if out=$(grep -nE "$1" $(ls src/*.blood | grep -vE "_tests\.blood$|/($2)\.blood$")); then
        echo "FAIL: $1 outside $2:"; echo "$out"; exit 1
    fi
    echo "ok: $1 only in $2"
}
only_in 'FsWrite\.' executor
only_in 'needs \{[^}]*FsWrite' 'executor|cli|ui|ui_state'
only_in 'std\.sys\.Fs([^a-zA-Z]|$)' 'files|main|db|playback|cli|consent'
# playback.blood plays a sound file of its own, platform.blood opens Linux's file picker, and nothing
# else may start a program.
only_in 'std\.sys\.(Process|command|spawn|run)' 'playback|platform'

"$blood" check >/dev/null || { echo "FAIL: the app itself doesn't check"; exit 1; }

# One check refuses every forbidden function at once. Each has to be named in its own refusal.
echo 'namespace marrow' > src/sneak.blood
tries=""
try_to() {
    printf '\npriv fn %s() needs %s fails { %s } {\n    %s\n}\n' "$1" "$2" "$3" "$4" >> src/sneak.blood
    tries="$tries $1:$5"
}
# What a client holds is read from its own source, so this follows it if it ever changes.
held() {
    row=$(sed -nE "s/^pub layer $1Live.* needs (\{[^}]*\}) \{\$/\1/p" src/*.blood)
    [ -n "$row" ] || { echo "FAIL: no needs row found for $1Live" >&2; exit 1; }
    echo "$row"
}
every_client='{ FsRead, SarvamApi, TokenFactory, Prism, Translate, DocAi, Saaras, Bulbul, Player, Db }'
bulbul=$(held Bulbul)
saaras=$(held Saaras)
app_write='FsWrite.write_new("/tmp/x", "x")?'
raw_write='std.sys.Fs.remove("/tmp/x")?'
try_to drafter_uses_FsWrite "$every_client" AppError "$app_write" FsWrite
try_to drafter_uses_Fs "$every_client" std.sys.IoError "$raw_write" std.sys.Fs
try_to bulbul_uses_FsWrite "$bulbul" AppError "$app_write" FsWrite
try_to bulbul_uses_Fs "$bulbul" std.sys.IoError "$raw_write" std.sys.Fs
try_to saaras_uses_FsWrite "$saaras" AppError "$app_write" FsWrite
try_to saaras_uses_Fs "$saaras" std.sys.IoError "$raw_write" std.sys.Fs

if out=$("$blood" check --all-errors 2>&1); then echo "FAIL: every forbidden function compiled"; exit 1; fi
for t in $tries; do
    name=${t%%:*}
    if echo "$out" | grep "service_wiring" | grep -F "(marrow.$name)" | grep -qF "${t#*:}\`"; then
        echo "ok: $name is refused"
    else
        echo "FAIL: $name was not refused, or for another reason:"; echo "$out"; exit 1
    fi
done
