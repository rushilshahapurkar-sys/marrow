"use client";

import { useState } from "react";
import { csvFor, exportName, icsFor, jsonFor, mailtoFor } from "@/lib/exports";
import { provenanceFor } from "@/lib/provenance";
import { evidenceFor, sourceSegments } from "@/lib/evidence";
import { LANGUAGES, languageName, MAX_PROMPT, proseLines } from "@/lib/text";
import { DownloadIcon, PlayIcon, StopIcon } from "./icons";
import { save, saveDraft } from "./Rail";
import { StepLine } from "./StepLine";
import { shown, writer, type Artifact, type Item, type Marrow } from "./useMarrow";

/** Copies the draft text to the clipboard. Uses the Clipboard API when available, and falls
    back to a hidden textarea + execCommand for browsers without it. Returns whether it
    succeeded. */
async function copyDraft(title: string, body: string): Promise<boolean> {
  const text = [title.trim(), ...proseLines(body).map((l) => l.text)].join("\n");
  if (navigator.clipboard?.writeText) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch { return false; }
}

/** One item: what was done to it, the document, and the one place it is decided. */
export function Pane({ item, marrow }: { item: Item; marrow: Marrow }) {
  const { status, artifact, steps, note } = item;
  const waiting = status === "waiting";
  return (
    <div className="t-page flex min-h-0 flex-1 flex-col">
      <header className="shrink-0 border-b border-line px-8 pb-4 pt-6 max-sm:px-4 max-sm:pt-4">
        <h3 lang={artifact?.lang} className="line-clamp-2 text-pretty break-words font-display text-heading font-semibold">{artifact ? shown(artifact).title : item.kind === "move" ? item.fileName : item.title}</h3>
        <Trace item={item} marrow={marrow} />
        {artifact && <Languages item={item} artifact={artifact} marrow={marrow} />}
      </header>

      <div tabIndex={0} role="region" aria-label={artifact ? "Draft" : "Progress"} className="min-h-0 flex-1 overflow-y-auto px-8 py-6 outline-offset-[-2px] max-sm:px-4">
        {artifact ? (
          <>
            <Document artifact={artifact} dim={marrow.changing} />
            {item.kind === "draft" && <SourceReview item={item} artifact={artifact} />}
          </>
        ) : (
          <div className="max-w-[640px]" aria-live="polite">
            {steps.length > 0 && <ol aria-label="Sarvam calls">{steps.map((s) => <StepLine key={s.id} step={s} />)}</ol>}
            {note && <p className={`t-page mt-4 text-pretty ${status === "failed" ? "text-amber" : "text-muted"}`}>{note}</p>}
            {status === "failed" && <button type="button" disabled={marrow.busy} onClick={() => void marrow.retry(item.id)} className="t-press mt-4 h-10 rounded-control bg-control px-4 hover:bg-control-hover disabled:opacity-50">Try again</button>}
          </div>
        )}
      </div>

      {marrow.notice && <p role="status" className="t-page shrink-0 px-8 py-2 text-pretty text-small max-sm:px-4">{marrow.notice}</p>}
      {waiting && artifact && <Refine item={item} marrow={marrow} />}
      {waiting ? <Decision item={item} marrow={marrow} /> : status !== "working" && status !== "failed" && <Outcome item={item} marrow={marrow} />}
    </div>
  );
}

/** The products this went through, in order, on one quiet line. The drafter ends read-only: only Approve writes. */
function Trace({ item, marrow }: { item: Item; marrow: Marrow }) {
  const { steps, artifact, status } = item;
  const now = marrow.refining ? `${writer(marrow.model)} is refining the draft` : marrow.translating ? `Sarvam Translate is writing it in ${languageName(marrow.translating)}` : "";
  const names = [...steps.map((s) => s.tool as string), ...(artifact && artifact.lang !== artifact.first ? ["Translate"] : [])];
  const path = [...new Set(names), ...(artifact ? ["Read-only"] : [])].join(" → ");
  return (
    <p aria-live="polite" className="mt-1 min-h-5 text-small text-muted" title={artifact && "The drafter can read but not write. Only Approve writes the file."}>
      {now ? <span className="t-shimmer">{now}</span> : path || (status === "working" ? "Starting" : "")}
    </p>
  );
}

function Languages({ item, artifact, marrow }: { item: Item; artifact: Artifact; marrow: Marrow }) {
  const { translating, changing, speaking } = marrow;
  return (
    <div data-tour="languages" className="mt-4 flex items-center gap-4 max-sm:flex-wrap max-sm:gap-2">
      <div role="group" aria-label="Language of the draft" className="flex min-w-0 flex-1 flex-wrap gap-0.5 max-sm:basis-full">
        {LANGUAGES.map((l) => {
          const on = translating ? translating === l.code : artifact.lang === l.code;
          return (
            <button key={l.code} type="button" aria-pressed={artifact.lang === l.code} aria-label={l.name} title={l.own} disabled={changing} onClick={() => void marrow.show(item, l.code)} className={`t-press h-8 w-9 rounded-control text-small ${on ? "bg-control text-bone" : "text-muted hover:bg-control/60 hover:text-bone"}`}>
              <span className={translating === l.code ? "t-shimmer" : ""}>{l.label}</span>
            </button>
          );
        })}
      </div>
      <button type="button" disabled={changing} onClick={() => (speaking ? marrow.stopSpeaking() : void marrow.listen(item))} className={`t-press flex h-8 w-24 shrink-0 items-center justify-center gap-2 rounded-control border border-control text-small text-bone disabled:opacity-50 ${speaking ? "bg-control" : "hover:bg-control"}`}>
        {speaking ? <StopIcon /> : <PlayIcon />}
        {speaking ? "Stop" : "Listen"}
      </button>
    </div>
  );
}

function Document({ artifact, dim }: { artifact: Artifact; dim: boolean }) {
  const { body } = shown(artifact);
  return (
    <div key={body} lang={artifact.lang} aria-busy={dim} className={`t-page max-w-[680px] space-y-3 text-[17px] leading-7 ${dim ? "opacity-40" : ""}`}>
      {proseLines(body).map((line, i) =>
        line.kind === "heading" ? <h4 key={i} className="pt-2 font-medium">{line.text}</h4>
        : line.kind === "item" ? <p key={i} className="flex gap-2"><span className="w-6 shrink-0 tabular-nums text-muted">{line.marker}</span><span className="min-w-0 break-words">{line.text}</span></p>
        : <p key={i} className="break-words">{line.text}</p>)}
    </div>
  );
}

/** What the source document holds for this draft, stated honestly: every action is matched
    against the extracted paragraphs, relevant actions with unverified claims are called out in
    amber, and the full extract stays readable. Nothing invents page numbers or confidence
    scores. */
function SourceReview({ item, artifact }: { item: Item; artifact: Artifact }) {
  const [open, setOpen] = useState(false);
  const original = artifact.versions[artifact.first]!;
  const made = evidenceFor(original.body, item.extract);
  const segments = sourceSegments(item.extract);
  const unverified = made.filter((m) => m.status === "unverified" || !m.factsVerified).length;
  return (
    <div className="px-8 pb-4 max-sm:px-4">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="t-press text-small text-muted underline underline-offset-2 hover:text-bone">
        {open ? "Hide the source" : `Check against the source${unverified ? ` (${unverified} not found)` : ""}`}
      </button>
      {open && (
        <div className="mt-3 max-h-72 space-y-3 overflow-y-auto rounded-control border border-control bg-canvas p-4 text-small">
          {made.map((m, i) => (
            <div key={i} className="space-y-1">
              <p className="break-words">{m.what}</p>
              {m.status === "relevant" ? (
                <>
                  {m.segments.slice(0, 1).map((s) => <p key={s.index} className="break-words text-muted">Source, paragraph {s.index + 1}: {s.text}</p>)}
                  {!m.factsVerified && <p className="break-words text-amber">Some claims are not in the source - check them before approving.</p>}
                </>
              ) : (
                <p className="break-words text-amber">Not found in the source - check this before relying on it.</p>
              )}
              {m.amounts.length > 0 && (
                <p className="break-words text-muted">
                  {m.amounts.map((a, j) => `${a} (${m.amountsVerified[j] ? "in source" : "not in source"})`).join(", ")}
                </p>
              )}
              {m.identifiers.length > 0 && (
                <p className="break-words text-muted">
                  {m.identifiers.map((id) => `${id} (${item.extract.includes(id) ? "in source" : "not in source"})`).join(", ")}
                </p>
              )}
            </div>
          ))}
          <p className="pt-1 text-muted">The full extract, as the reader got it:</p>
          {segments.map((s) => <p key={s.index} className="break-words text-muted">{s.text}</p>)}
          {item.note && <p className="border-t border-control pt-2 text-muted">{item.note}</p>}
        </div>
      )}
    </div>
  );
}

function Refine({ item, marrow }: { item: Item; marrow: Marrow }) {
  const [request, setRequest] = useState("");
  const { changing, refining } = marrow;
  const ready = !changing && !!request.trim();
  async function submit() {
    if (ready && await marrow.update(item, request.trim())) setRequest("");
  }
  return (
    <form className="shrink-0 px-8 pb-3 pt-1 max-sm:px-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <div data-tour="refine" className="flex items-center gap-1 rounded-control border border-control bg-canvas p-1 transition-colors focus-within:border-control-hover">
        <input
          value={request}
          onChange={(e) => setRequest(e.target.value)}
          onKeyDown={(e) => {
            // With words typed, ⌘Return updates the draft. It must not approve the old one.
            if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey) || !request.trim()) return;
            e.preventDefault();
            void submit();
          }}
          readOnly={refining}
          maxLength={MAX_PROMPT}
          aria-label="Refine draft"
          placeholder="Refine draft… e.g. “shorter” or “more formal”"
          className="h-9 min-w-0 flex-1 bg-transparent px-3 outline-none placeholder:text-muted"
        />
        {item.before && !request && <button type="button" disabled={changing} onClick={() => marrow.takeBack(item)} className="t-press h-9 shrink-0 rounded-badge px-3 text-small text-muted hover:text-bone">Undo update</button>}
        <button type="submit" disabled={!ready} className="t-press h-9 w-24 shrink-0 rounded-badge bg-control text-small font-medium text-bone hover:bg-control-hover disabled:text-muted disabled:hover:bg-control">{refining ? "Updating" : "Update"}</button>
      </div>
    </form>
  );
}

const footer = "flex min-h-16 shrink-0 items-center gap-2 border-t border-line bg-lifted px-8 py-3 max-sm:flex-wrap max-sm:px-4";

function Decision({ item, marrow }: { item: Item; marrow: Marrow }) {
  return (
    <div data-tour="decide" className={footer}>
      <p className="line-clamp-1 min-w-0 flex-1 break-all font-mono text-small text-muted max-sm:basis-full" title={item.target}>{item.target}</p>
      <button type="button" disabled={marrow.changing} onClick={() => marrow.decide(item, false)} className="t-press h-10 rounded-control px-4 text-muted hover:bg-control hover:text-bone disabled:opacity-50 max-sm:flex-1">Skip</button>
      <button type="button" disabled={marrow.changing} onClick={() => marrow.decide(item, true)} className="t-press h-10 rounded-control bg-blood px-4 font-medium text-white hover:bg-blood-hover disabled:opacity-50 max-sm:flex-1">
        Approve <kbd className="ml-1 font-sans pointer-coarse:hidden">⌘↵</kbd>
      </button>
    </div>
  );
}

/** What was decided. The page can't reach your files, so it says what the Mac app does. */
function Outcome({ item, marrow }: { item: Item; marrow: Marrow }) {
  const { status, kind, target } = item;
  const action = "t-press flex h-10 shrink-0 items-center gap-2 rounded-control bg-control px-4 hover:bg-control-hover";
  const text = status === "Skipped" ? "Nothing was written." : status === "Undone" ? "Put back in ~/Downloads." : status === "Left alone" ? "Nothing was moved." : `In the Mac app this ${kind === "draft" ? "writes" : "moves the file to"}`;
  const did = status === "Approved" || status === "Sorted";
  return (
    <div data-tour="decide" className={`${footer} t-page`}>
      {did && (
        <button type="button" onClick={() => marrow.forget(item.id)} className="t-press flex h-10 shrink-0 items-center rounded-control border border-control px-4 text-small text-muted hover:text-bone">
          Delete
        </button>
      )}
      <p className="min-w-0 flex-1 text-small text-muted"><span className="mr-2 font-medium text-bone">{status}</span>{text} {did && <span className="break-all font-mono">{target}</span>}</p>
      {status === "Approved" && kind === "draft" && <button type="button" onClick={() => saveDraft(item)} className={action}><DownloadIcon />Download .md</button>}
      {status === "Approved" && kind === "draft" && <Exports item={item} />}
      {status === "Sorted" && <button type="button" onClick={() => marrow.undo(item.id)} className={action}>Undo</button>}
    </div>
  );
}

/** What else an approved draft can become. The calendar is offered only when the draft has a
    dated action, and the document's own words never become events. */
function Exports({ item }: { item: Item }) {
  const draft = shown(item.artifact!);
  const [more, setMore] = useState(false);
  const action = "t-press flex h-10 shrink-0 items-center gap-2 rounded-control bg-control px-4 hover:bg-control-hover";
  const ics = icsFor(draft.title, draft.body);
  if (!ics && !draft.body.trim()) return null;
  const made = evidenceFor(draft.body, item.extract);
  const provenance = provenanceFor({
    reading: item.by,
    unverifiedCount: made.filter((m) => m.status === "unverified").length,
    actionCount: made.length,
    coverage: item.note ? [item.note] : [],
    approved: item.status === "Approved",
  });
  return (
    <div className="relative">
      <button type="button" onClick={() => setMore(!more)} aria-expanded={more} className={action}>
        <DownloadIcon />More{more ? " ↑" : " ↓"}
      </button>
      {more && (
        <div className="absolute bottom-12 right-0 z-10 flex flex-col gap-1 rounded-control bg-control p-2 shadow-[0_16px_32px_-8px_#0c0a0a]">
          {ics && (
            <button type="button" onClick={() => save(exportName(draft.title, "ics"), ics, "text/calendar")} className="t-press rounded-control px-3 py-2 text-left text-small text-bone hover:bg-control-hover">Calendar .ics</button>
          )}
          {csvFor(draft.body) && (
            <button type="button" onClick={() => save(exportName(draft.title, "csv"), csvFor(draft.body), "text/csv")} className="t-press rounded-control px-3 py-2 text-left text-small text-bone hover:bg-control-hover">Table .csv</button>
          )}
          <button type="button" onClick={() => save(exportName(draft.title, "json"), jsonFor(draft.title, draft.body, provenance), "application/json")} className="t-press rounded-control px-3 py-2 text-left text-small text-bone hover:bg-control-hover">Data .json</button>
          <button type="button" onClick={() => void copyDraft(draft.title, draft.body)} className="t-press rounded-control px-3 py-2 text-left text-small text-bone hover:bg-control-hover">Copy text</button>
          <a href={mailtoFor(draft.title, draft.body)} className="t-press rounded-control px-3 py-2 text-left text-small text-bone hover:bg-control-hover">Email draft</a>
        </div>
      )}
    </div>
  );
}
