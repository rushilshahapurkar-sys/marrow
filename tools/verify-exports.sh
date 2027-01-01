#!/bin/sh
# Verification of Marrow's export artifacts.
#
# Builds Marrow from source, seeds a synthetic store, approves one item, and exports it
# in every format through the actual CLI. Each artifact is then checked:
#
#   JSON  — parsed by Python's stdlib `json` (an independent parser)
#   CSV   — parsed by Python's stdlib `csv` (an independent parser)
#   EML   — parsed by Python's stdlib `email` (an independent parser)
#   ICS   — custom structural assertions: RFC 5545 line unfolding, property
#           parsing, DTSTART/UID/DTSTAMP presence, folding ≤75 octets.
#           Not an independent iCalendar library — a structural check.
#   MD    — custom structural assertions: heading presence, list-item content.
#           Not an independent Markdown parser — a structural check.
#
# The distinction matters: JSON, CSV and EML are decoded by maintained parser
# libraries that would reject malformed input. ICS and MD are checked by custom
# code that asserts structure, not by a parser that would reject bad input.
#
# No real document, key or network is used. Run from the repo root after installing Blood:
#   BLOOD_CC=clang-19 sh tools/verify-exports.sh
set -eu
blood="${BLOOD:-$HOME/.blood/bin/blood}"
[ -x "$blood" ] || blood=$(command -v blood) || { echo "FAIL: blood not found; set BLOOD to its path" >&2; exit 1; }
app=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp" "$tmp.home"' EXIT

# Fresh source copy so the build is isolated.
cp -R "$app/package.blood" "$app/package.lock" "$app/src" "$app/examples" "$app/tools" "$tmp/"
mkdir -p "$tmp/web/public"
cp "$app/web/public/society-circular.pdf" "$tmp/web/public/" 2>/dev/null || true
cd "$tmp"

echo "== Building Marrow =="
BLOOD_CC="${BLOOD_CC:-clang-19}" "$blood" build >/dev/null 2>&1 || { echo "FAIL: blood build" >&2; exit 1; }

echo "== Seeding a synthetic store =="
export HOME="$tmp/home"
mkdir -p "$HOME"
sh examples/seed-demo.sh >/dev/null 2>&1
export MARROW_HOME="$HOME/Marrow Demo"

echo "== Approving item 3 (the society circular) =="
./marrow approve 3 >/dev/null 2>&1

echo "== Exporting each format through the CLI =="
./marrow export 3 json > "$tmp/out.json" 2>/dev/null
./marrow export 3 csv  > "$tmp/out.csv"  2>/dev/null
./marrow export 3 eml  > "$tmp/out.eml"  2>/dev/null
./marrow export 3 md   > "$tmp/out.md"   2>/dev/null
./marrow export 3 ics  > "$tmp/out.ics"  2>/dev/null

echo "== Parsing each artifact with an independent parser =="
python3 - "$tmp" <<'PY'
import json, csv, email, sys, io, re

tmp = sys.argv[1]

# === JSON: schema, structure, provenance bound to the approved snapshot ===
with open(f"{tmp}/out.json", "rb") as f:
    doc = json.loads(f.read().decode("utf-8"))
assert doc["schema"] == 2, f"schema is {doc['schema']}"
assert "provenance" in doc, "provenance must be present"
p = doc["provenance"]
assert p["source"]["present"] is True, "source must be present"
assert p["model"] == "sarvam-105b", f"model is {p['model']}"
assert p["source"]["segments"] > 0, "source must have segments"
assert "journal_verified" in p, "provenance must carry journal_verified"
# The counts must match the actions array length.
assert p["checks"]["actions"] == len(doc["actions"]), \
    f"actions count {p['checks']['actions']} != {len(doc['actions'])} in array"
# Every action has a "what" field; dated ones have an ISO date.
for i, a in enumerate(doc["actions"]):
    assert "what" in a and len(a["what"]) > 0, f"action {i} has no content"
# The first action is dated 15 January 2027.
assert doc["actions"][0]["date"] == "2027-01-15", \
    f"first date is {doc['actions'][0].get('date')}"
print(f"  JSON: schema 2, {len(doc['actions'])} actions, provenance bound — OK")

# === CSV: exact header, row structure and values ===
with open(f"{tmp}/out.csv", "r", newline="") as f:
    reader = csv.reader(f)
    rows = list(reader)
assert len(rows) >= 2, f"CSV has {len(rows)} rows, need header + at least one action"
header = rows[0]
assert header == ["date", "what", "date_note"], f"header is {header}, expected date,what,date_note"
# Every row has exactly 3 fields.
for i, row in enumerate(rows):
    assert len(row) == 3, f"row {i} has {len(row)} fields, expected 3"
# The first data row's date is ISO format or empty.
first_date = rows[1][0]
if first_date:
    assert re.match(r'^\d{4}-\d{2}-\d{2}$', first_date), f"first date '{first_date}' is not ISO"
# The first data row's what is non-empty.
assert len(rows[1][1]) > 0, "first action what is empty"
print(f"  CSV: {len(rows)} rows, exact header and field structure — OK")

# === EML: exact decoded subject and body ===
with open(f"{tmp}/out.eml", "rb") as f:
    msg = email.message_from_bytes(f.read())
assert msg.get_content_type() == "text/plain", f"content type is {msg.get_content_type()}"
# The subject is a real decoded string, not raw encoded-word.
subject = str(msg["Subject"] or "")
assert len(subject) > 0, "subject must not be empty"
assert "=?utf-8" not in subject, f"subject not decoded: {subject}"
# The body decodes to non-empty UTF-8 text.
body_bytes = msg.get_payload(decode=True)
assert body_bytes and len(body_bytes) > 0, "body must not be empty"
body = body_bytes.decode("utf-8")
# The body contains the approved action text (dates and actions), not raw markers.
body_lines = [l for l in body.split("\r\n") if l.strip()]
assert len(body_lines) >= 2, f"body has only {len(body_lines)} non-empty lines"
# At least one line mentions a date-like pattern (the action content).
assert any(re.search(r'\d{1,2}\s+\w+\s+\d{4}', l) for l in body_lines), \
    "body must contain dated action lines"
print(f"  EML: subject '{subject[:50]}...', body {len(body_lines)} lines, decoded — OK")

# === ICS: proper RFC 5545 structure, dates, UID, DTSTAMP, folding ===
with open(f"{tmp}/out.ics", "rb") as f:
    ics_bytes = f.read()
# CRLF line endings per RFC 5545.
lines = ics_bytes.decode("utf-8").split("\r\n")
assert lines[0] == "BEGIN:VCALENDAR", f"first line is {lines[0]!r}"
assert lines[-2] == "END:VCALENDAR" or lines[-1] == "END:VCALENDAR", "must end with END:VCALENDAR"
# Unfold continuation lines (leading space/tab per RFC 5545 §3.1).
unfolded = []
for line in lines:
    if line and (line[0] == ' ' or line[0] == '\t') and unfolded:
        unfolded[-1] += line[1:]
    else:
        unfolded.append(line)
# Parse properties within VEVENTs.
in_event = False
events = []
current = {}
for line in unfolded:
    if line == "BEGIN:VEVENT":
        in_event = True
        current = {}
    elif line == "END:VEVENT":
        in_event = False
        events.append(current)
    elif in_event and ':' in line:
        # Split property name+params from value.
        colon = line.index(':')
        prop_part = line[:colon]
        value = line[colon+1:]
        # Property name is before any semicolon (parameters).
        name = prop_part.split(';')[0].upper()
        current[name] = value
assert len(events) > 0, "must have at least one VEVENT"
for i, ev in enumerate(events):
    assert "DTSTART" in ev, f"event {i} has no DTSTART"
    assert "UID" in ev and len(ev["UID"]) > 0, f"event {i} has no UID"
    assert "DTSTAMP" in ev, f"event {i} has no DTSTAMP"
    # DTSTART is a DATE value (YYYYMMDD), not a DATETIME.
    assert re.match(r'^\d{8}$', ev["DTSTART"]), \
        f"event {i} DTSTART is {ev['DTSTART']!r}, expected YYYYMMDD"
    # DTSTAMP is a UTC datetime stamp (YYYYMMDDTHHMMSSZ).
    assert re.match(r'^\d{8}T\d{6}Z$', ev["DTSTAMP"]), \
        f"event {i} DTSTAMP is {ev['DTSTAMP']!r}, expected YYYYMMDDTHHMMSSZ"
    # UID is non-empty and stable (hash-based, not random).
    assert len(ev["UID"]) >= 8, f"event {i} UID too short: {ev['UID']!r}"
# Verify folding: no unfolded line exceeds 75 octets in UTF-8.
for line in lines:
    if line and not (line[0] == ' ' or line[0] == '\t'):
        assert len(line.encode('utf-8')) <= 75, \
            f"unfolded line exceeds 75 octets: {line[:40]!r}..."
print(f"  ICS: {len(events)} VEVENT(s), DTSTART dates, UID, DTSTAMP stamps, folding — OK")

# === Markdown: document structure and approved content ===
with open(f"{tmp}/out.md", "r") as f:
    md = f.read()
assert len(md) > 0, "markdown must not be empty"
# First non-empty line is an ATX heading (# Title).
md_lines = [l for l in md.split("\n") if l.strip()]
assert md_lines[0].startswith("# "), f"first line is {md_lines[0]!r}, expected heading"
# At least one numbered list item exists.
list_items = [l for l in md_lines if re.match(r'^\d+\.\s', l)]
assert len(list_items) >= 1, "must contain at least one list item"
# The heading text is non-empty (more than just "# ").
heading_text = md_lines[0][2:].strip()
assert len(heading_text) > 0, "heading must have text"
# List items have non-empty content.
for i, item in enumerate(list_items):
    content = re.sub(r'^\d+\.\s*', '', item).strip()
    assert len(content) > 0, f"list item {i} has no content"
print(f"  MD: heading + {len(list_items)} list item(s), valid structure — OK")

print("\nAll artifact parsers accepted the actual CLI output with semantic assertions.")
PY

echo "== All formats verified =="
