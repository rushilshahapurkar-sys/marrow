"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Composer } from "./Composer";
import { FileIcon } from "./icons";
import { Light } from "./Light";
import { Pane } from "./Pane";
import { Rail } from "./Rail";
import { useMarrow, type Marrow } from "./useMarrow";
import { APPROVE_STEP, Tour, TOUR_EVENT, markTourSeen, tourSeen } from "./Tour";

/** How long a first-time visitor looks at the workspace before the tour opens. Scrolling past it doesn't count. */
const TOUR_DELAY_MS = 600;

export function Workspace() {
  const marrow = useMarrow();
  const { open, changing } = marrow;
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  // Children fire their own enter and leave events, so the drop zone counts them.
  const depth = useRef(0);
  const panel = useRef<HTMLDivElement>(null);

  /** The open step of the tour, or null. */
  const [step, setStep] = useState<number | null>(null);
  function tour(to: number) {
    // Every step points at a real draft, even after the last one was decided.
    marrow.openSome();
    setStep(to);
  }
  const startTour = useRef(() => {});
  const untouched = useRef(true);
  useEffect(() => {
    startTour.current = () => { markTourSeen(); tour(0); };
    untouched.current = !marrow.items.length && !file && step === null;
  });
  const closeTour = useCallback(() => {
    setStep(null);
    panel.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const onTour = () => startTour.current();
    addEventListener(TOUR_EVENT, onTour);
    let timer: ReturnType<typeof setTimeout>;
    const seen = new IntersectionObserver(([entry]) => {
      clearTimeout(timer);
      if (entry.isIntersecting) timer = setTimeout(() => { if (untouched.current && !tourSeen()) startTour.current(); }, TOUR_DELAY_MS);
    }, { rootMargin: "-40% 0px" });
    seen.observe(panel.current!);
    return () => { removeEventListener(TOUR_EVENT, onTour); clearTimeout(timer); seen.disconnect(); };
  }, []);

  const approve = useRef<() => boolean>(() => false);
  useEffect(() => {
    approve.current = () => {
      if (!open || open.status !== "waiting" || changing || (step !== null && step !== APPROVE_STEP)) return false;
      marrow.decide(open, true);
      return true;
    };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey) || e.repeat || e.defaultPrevented) return;
      // A draft that is off screen must not be approved by a key press.
      const box = panel.current!.getBoundingClientRect();
      if (box.top > innerHeight * 0.6 || box.bottom < innerHeight * 0.4) return;
      if (approve.current()) e.preventDefault();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  return (
    <section id="agent" aria-labelledby="agent-title" className="mx-auto max-w-[1360px] scroll-mt-6 px-6 pt-24 max-sm:px-4 max-sm:pt-16">
      <h2 id="agent-title" className="max-w-[14em] text-balance font-display text-display font-semibold">Hand it the thing you keep avoiding</h2>
      <div className="relative isolate mt-10 overflow-hidden rounded-[24px] p-10 max-lg:p-5 max-sm:-mx-4 max-sm:rounded-none max-sm:px-3 max-sm:py-8">
      <Light center={[-1.05, -1.1]} radius={1.35} width={1.15} />
      <div
        ref={panel}
        data-tour-panel
        tabIndex={-1}
        className="relative grid h-[min(800px,calc(100svh-128px))] min-h-[600px] scroll-mt-6 grid-cols-[296px_minmax(0,1fr)] overflow-hidden rounded-[16px] border border-line bg-surface outline-none shadow-[0_32px_64px_-16px_#0c0a0acc] max-lg:h-auto max-lg:grid-cols-1"
        onDragEnter={(e) => { e.preventDefault(); depth.current += 1; setOver(true); }}
        onDragLeave={() => { depth.current -= 1; if (!depth.current) setOver(false); }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          depth.current = 0;
          setOver(false);
          if (!e.dataTransfer.files[0]) return;
          marrow.select(null);
          setFile(e.dataTransfer.files[0]);
        }}
      >
        <Rail marrow={marrow} />
        <ConsentLine consented={marrow.consented} agree={marrow.agree} revoke={marrow.revoke} />
        <div className="flex min-h-0 min-w-0 flex-col max-lg:h-[min(720px,86svh)]">
          {open ? <Pane key={open.id} item={open} marrow={marrow} /> : <Composer marrow={marrow} file={file} setFile={setFile} />}
        </div>
        <div aria-hidden={!over} data-over={over} className="t-drop pointer-events-none absolute inset-2 z-10 grid place-items-center rounded-panel border border-dashed border-bone bg-canvas/90">
          <p className="flex items-center gap-3 text-title"><span className="t-drop-icon"><FileIcon /></span>Let go to hand it over</p>
        </div>
      </div>
      </div>
      {step !== null && <Tour step={step} setStep={tour} close={closeTour} />}
      <p className="mt-4 max-w-[60em] text-pretty text-small text-muted">
        Files and recordings go to Sarvam to be read. This page doesn&rsquo;t store them, and closing it clears everything. It runs the Mac app&rsquo;s prompts and models from a web server, so it can&rsquo;t touch the files on your computer. The samples are made up.
      </p>
    </section>
  );
}

/** What leaves the device and why, and the switch that controls it. Shown until the reader
    agrees, and always available to take the agreement back. */
function ConsentLine({ consented, agree, revoke }: { consented: boolean; agree: () => void; revoke: () => void }) {
  if (consented) {
    return (
      <p className="shrink-0 px-4 pb-2 text-small text-muted">
        Uploads allowed. The text, file or recording you hand over goes to Sarvam&apos;s cloud to be read and drafted;
        this preview keeps nothing on disk.{" "}
        <button type="button" onClick={revoke} className="t-press underline underline-offset-2 hover:text-bone">
          Revoke
        </button>
      </p>
    );
  }
  return (
    <div className="shrink-0 px-4 pb-2 text-small">
      <p className="text-pretty text-muted">
        Before anything is uploaded: the words, file or recording you hand over go to Sarvam&apos;s cloud AI services to be read
        and drafted. This preview stores nothing on disk, and the queue lives only in this tab. Nothing is sent until you agree.
      </p>
      <button type="button" onClick={agree} className="t-press mt-1 h-10 rounded-control bg-control px-4 hover:bg-control-hover">
        I understand - allow uploads
      </button>
    </div>
  );
}