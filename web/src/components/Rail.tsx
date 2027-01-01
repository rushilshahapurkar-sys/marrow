"use client";

import { useRef } from "react";
import { draftFileName } from "@/lib/text";
import { ArchiveIcon, DownloadIcon, FileIcon, PlusIcon } from "./icons";
import { isOpen, markdown, shown, type Item, type Marrow } from "./useMarrow";

export function save(name: string, text: string, mime = "text/markdown") {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function saveDraft(item: Item) {
  const draft = shown(item.artifact!);
  save(draftFileName(draft.title), markdown(draft));
}

const CIRCULAR = "society-circular.pdf";
/** Left to choose, the drafter sometimes answers a circular with a letter to the sender. */
const CIRCULAR_ASK = "Make a checklist of what I have to do, with the dates.";
/** The size of a small wallpaper pack. Prism sees the name, kind and size, never what's inside. */
const CHORE_BYTES = 480_000;

async function sample(name: string): Promise<File> {
  const res = await fetch(`/${name}`);
  if (!res.ok) throw new Error();
  return new File([await res.blob()], name);
}

const small = "t-press flex h-6 items-center gap-1.5 rounded-badge bg-control px-2 text-small text-bone hover:bg-control-hover";

export function Rail({ marrow }: { marrow: Marrow }) {
  const { items, open, busy, tab, setTab } = marrow;
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const queue = items.filter(isOpen);
  const activity = items.filter((t) => !isOpen(t));
  const names = [`Queue ${queue.length}`, `Activity ${activity.length}`];

  const start = (name: string, text: string) =>
    sample(name).then((file) => marrow.send({ text, file }), () => { marrow.select(null); marrow.say("The sample didn't load. Try again."); });
  const samples = [
    { label: "Sample Circular", kind: ".pdf", icon: <FileIcon />, run: () => void start(CIRCULAR, CIRCULAR_ASK) },
    { label: "Sample Chore", kind: ".zip", icon: <ArchiveIcon />, run: () => marrow.send({ text: "", file: new File([new Uint8Array(CHORE_BYTES)], "wallpaper-pack.zip") }) },
  ];

  return (
    <aside data-tour="capture" aria-label="Your tasks" className="flex min-h-0 min-w-0 flex-col border-r border-line bg-canvas/60 max-lg:border-b max-lg:border-r-0">
      <div className="space-y-2 p-3">
        <button type="button" onClick={() => marrow.select(null)} aria-pressed={!open} className={`t-press flex h-9 w-full items-center gap-3 rounded-control px-2 ${open ? "text-muted hover:bg-lifted hover:text-bone" : "bg-lifted text-bone"}`}><PlusIcon />New draft</button>
        <div role="tablist" aria-label="Queue and activity" className="relative grid grid-cols-2 rounded-control bg-surface p-1">
          <span aria-hidden="true" className="t-tabs-pill absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-badge bg-control" style={{ transform: `translateX(${tab * 100}%)` }} />
          {names.map((name, i) => (
            <button
              key={i}
              ref={(el) => { tabs.current[i] = el; }}
              type="button"
              role="tab"
              id={`tab-${i}`}
              data-tour={i === 1 ? "activity" : undefined}
              aria-selected={tab === i}
              aria-controls="rail-list"
              tabIndex={tab === i ? 0 : -1}
              onClick={() => setTab(i)}
              onKeyDown={(e) => {
                if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                setTab(1 - i);
                tabs.current[1 - i]?.focus();
              }}
              className={`relative h-8 rounded-badge text-small tabular-nums transition-colors ${tab === i ? "text-bone" : "text-muted hover:text-bone"}`}
            >
              {name}
            </button>
          ))}
        </div>
      </div>

      <div id="rail-list" role="tabpanel" aria-labelledby={`tab-${tab}`} className="min-h-0 flex-1 overflow-y-auto max-lg:max-h-56">
        {tab === 0 ? (
          queue.length ? queue.map((t) => <Waiting key={t.id} item={t} on={t.id === open?.id} onOpen={() => marrow.select(t.id)} />) : <Note>Nothing waiting</Note>
        ) : activity.length ? (
          activity.map((t) => <Decided key={t.id} item={t} on={t.id === open?.id} onOpen={() => marrow.select(t.id)} onUndo={() => marrow.undo(t.id)} />)
        ) : (
          <Note>Nothing decided yet</Note>
        )}
      </div>

      <div className="border-t border-line p-3 max-lg:grid max-lg:grid-cols-2">
        {samples.map((s) => (
          <button key={s.label} type="button" disabled={busy} onClick={s.run} className="t-press flex h-9 w-full items-center gap-3 rounded-control px-2 text-left text-small text-muted hover:bg-lifted hover:text-bone disabled:opacity-50">
            {s.icon}
            <span className="flex-1 text-bone">{s.label}</span>
            <span className="font-mono text-[12px]">{s.kind}</span>
          </button>
        ))}
      </div>
    </aside>
  );
}

const Note = ({ children }: { children: string }) => <p className="px-5 py-1 text-small text-muted">{children}</p>;

const row = (on: boolean) => `block w-full border-l-2 py-3 pl-[18px] pr-4 text-left outline-offset-[-2px] transition-colors ${on ? "border-blood bg-lifted" : "border-transparent hover:bg-lifted/60"}`;
const Badge = ({ children }: { children: string }) => <span className="rounded-badge bg-control px-1.5 text-[11px] font-medium leading-[18px] text-muted">{children}</span>;

function Waiting({ item, on, onOpen }: { item: Item; on: boolean; onOpen: () => void }) {
  const { artifact, status } = item;
  return (
    <div className="t-row">
      <button type="button" aria-current={on || undefined} onClick={onOpen} className={row(on)}>
        <span lang={artifact?.lang} className="line-clamp-1 break-all">{artifact ? shown(artifact).title : item.title}</span>
        <span className="mt-1 flex items-center gap-2 text-small text-muted">
          <Badge>{item.badge}</Badge>
          <span className={status === "working" ? "t-shimmer" : ""}>{status === "working" ? "Working" : status === "failed" ? "Needs another try" : "Waiting for you"}</span>
        </span>
      </button>
    </div>
  );
}

function Decided({ item, on, onOpen, onUndo }: { item: Item; on: boolean; onOpen: () => void; onUndo: () => void }) {
  const { status, kind } = item;
  const done = status === "Approved" || status === "Sorted";
  return (
    <div className="t-row">
      <div className="relative">
        <button type="button" aria-current={on || undefined} onClick={onOpen} className={row(on)}>
          <span className="line-clamp-1 break-all pr-16">{kind === "move" ? item.fileName : item.title}</span>
          <span className="mt-1 flex items-center gap-2 text-small text-muted">
            <Badge>{item.badge}</Badge>
            <span className={done ? "text-sage" : ""}>{status}</span>
            <span className="line-clamp-1">{item.by}</span>
          </span>
        </button>
        <div className="absolute right-4 top-3">
          {status === "Sorted" && <button type="button" aria-label={`Undo sorting ${item.fileName}`} onClick={onUndo} className={small}>Undo</button>}
          {status === "Approved" && kind === "draft" && <button type="button" aria-label={`Download ${item.title}`} onClick={() => saveDraft(item)} className={small}><DownloadIcon className="size-3.5" />.md</button>}
        </div>
      </div>
    </div>
  );
}
