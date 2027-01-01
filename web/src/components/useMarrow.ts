"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { askPulse, capture, refine, speak, translate, type Draft } from "@/lib/client";
import recorded from "@/lib/recorded.json";
import { MAX_SOURCE } from "@/lib/refine";
import { advance, type RunEvent, type Step, type Tool } from "@/lib/steps";
import { audioType, clipped, draftFileName, languageName, MAX_FILE_BYTES, sortOf, spokenPieces, writtenIn, type LangCode } from "@/lib/text";

export type Model = "105b" | "deepseek";

/** A draft in every language it has been shown in. */
export type Artifact = { lang: LangCode; first: LangCode; versions: Partial<Record<LangCode, Draft>> };

export type Status = "working" | "failed" | "waiting" | "Approved" | "Skipped" | "Sorted" | "Left alone" | "Undone";

export type Item = {
  id: number;
  badge: "PULSE" | "VOICE" | "PDF" | "FILE" | "PROMPT";
  /** A draft becomes a file. A move only puts one away. */
  kind: "draft" | "move";
  status: Status;
  title: string;
  fileName: string;
  /** What was read from the file. */
  extract: string;
  target: string;
  /** Who decided it. */
  by: string;
  steps: Step[];
  /** Why it was sorted, or what stopped it. */
  note: string;
  artifact?: Artifact;
  /** What the last Update replaced, so it can be taken back. */
  before?: Pick<Item, "artifact" | "title" | "target">;
};

/** A press meant for the last draft must not decide the next one. */
const SETTLE_MS = 400;
/** Longer text files are data, not something to read. */
const MAX_TEXT_BYTES = 262_144;
/** The shortest WAV there is. Playing it inside the click lets Safari play the real sound later. */
const SILENCE = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YQAAAAA=";

export const isOpen = (t: Item) => t.status === "waiting" || t.status === "working" || t.status === "failed";
export const shown = (a: Artifact): Draft => a.versions[a.lang]!;
export const markdown = ({ title, body }: Draft) => `# ${title}\n\n${body}\n`;
export const writer = (model: Model): Tool => (model === "deepseek" ? "Token Factory" : "Sarvam 105B");

const words = (e: unknown) => (e instanceof Error ? e.message : "Something broke. Try again.");
const targetOf = (id: number, title: string) => `drafts/${id}-${draftFileName(title)}`;
const artifactOf = (draft: Draft): Artifact => {
  const lang = writtenIn(draft.body);
  return { lang, first: lang, versions: { [lang]: draft } };
};

type Capture = { text: string; file?: File | null };

export function useMarrow() {
  const [items, setItems] = useState<Item[]>([]);
  const [openId, setOpenId] = useState<number | null>(null);
  /** 0 is Queue and 1 is Activity. */
  const [tab, setTab] = useState(0);
  const [model, setModel] = useState<Model>("105b");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [translating, setTranslating] = useState<LangCode | null>(null);
  const [refining, setRefining] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  /** Upload consent: remembered per browser, revocable from the consent line in the workspace. */
  const [consented, setConsented] = useState(() => {
    try {
      return localStorage.getItem("marrow.consent.v1") === "yes";
    } catch {
      return false;
    }
  });
  function agree() {
    setConsented(true);
    setNotice("");
    try {
      localStorage.setItem("marrow.consent.v1", "yes");
    } catch {}
  }
  function revoke() {
    setConsented(false);
    try {
      localStorage.removeItem("marrow.consent.v1");
    } catch {}
    setNotice("Upload consent revoked. Nothing can leave the device until you agree again.");
  }
  /** Forgets one item: the queue entry, its draft, its extract and any stored recording go.
      The preview keeps nothing on disk, so removing it from the queue removes everything. */
  function forget(id: number) {
    const item = items.find((t) => t.id === id);
    if (!item || item.status === "working") return;
    captures.current.delete(id);
    stopSpeaking();
    setItems((all) => all.filter((t) => t.id !== id));
    if (openId === id) {
      setOpenId(null);
      setTab(0);
    }
    setNotice(`Forgot "${item.title}". Nothing about it remains in this preview.`);
  }
  const nextId = useRef(1);
  const running = useRef(false);
  const settledAt = useRef(0);
  const player = useRef<{ audio: HTMLAudioElement; stop: AbortController } | null>(null);
  const sounds = useRef(new Map<string, Blob>());
  /** What to run again when a capture failed. */
  const captures = useRef(new Map<number, Capture>());

  const open = items.find((t) => t.id === openId) ?? null;
  /** The open draft is being changed, so it can't be decided or changed again yet. */
  const changing = refining || !!translating;

  const stopSpeaking = useCallback(() => {
    player.current?.stop.abort();
    player.current?.audio.pause();
    player.current = null;
    setSpeaking(false);
  }, []);
  useEffect(() => stopSpeaking, [stopSpeaking]);

  const settle = () => { settledAt.current = performance.now() + SETTLE_MS; };
  const patch = (id: number, change: Partial<Item> | ((t: Item) => Partial<Item>)) =>
    setItems((all) => all.map((t) => (t.id === id ? { ...t, ...(typeof change === "function" ? change(t) : change) } : t)));

  function select(id: number | null) {
    if (id === openId) return;
    stopSpeaking();
    setNotice("");
    setOpenId(id);
  }

  type Tell = (event: RunEvent) => void;

  async function draftInto(id: number, tell: Tell, { text, file }: Capture, source?: "pulse") {
    const form = new FormData();
    form.set("prompt", text);
    form.set("model", model);
    if (source) form.set("source", source);
    if (file) form.set("file", file);
    const made = await capture(form, tell);
    settle();
    // What the reader should know about how complete the reading was, in one place.
    const note = [
      made.partial ? "Some pages of the document could not be read, so the draft may be missing work." : "",
      made.clipped ? `Read the first ${made.clipped.kept.toLocaleString("en-IN")} of ${made.clipped.total.toLocaleString("en-IN")} characters; the rest was not used.` : "",
    ].filter(Boolean).join(" ");
    patch(id, { status: "waiting", title: made.title, extract: made.extract, artifact: artifactOf({ title: made.title, body: made.body }), target: targetOf(id, made.title), note });
  }

  /** What Pulse does with a new file in the Mac app: Prism decides, and only sure chores skip the queue. */
  async function pulse(id: number, tell: Tell, sent: Capture & { file: File }) {
    const { file } = sent;
    const { reader } = sortOf(file.name);
    const text = reader === "plain" && file.size <= MAX_TEXT_BYTES ? clipped(await file.text(), 2000) : "";
    const from = performance.now();
    // Below zero, because the server numbers its own steps from 1.
    tell({ type: "start", id: -1, tool: "Prism", doing: `Sorting ${file.name}`, input: `Name, kind and size of ${file.name}` });
    const { route, folder, odds } = await askPulse({ name: file.name, size: file.size, text });
    const sure = `${Math.floor(odds.chore * 100)}% sure`;
    const result = route === "auto" ? `A chore, ${sure}` : route === "snooze" ? "Not ready, leave it" : "This one needs you";
    tell({ type: "done", id: -1, ms: Math.round(performance.now() - from), result, output: JSON.stringify(odds, null, 2) });
    const path = `~/Downloads/${folder}/${file.name}`;
    if (route === "review" && reader !== "none") return draftInto(id, tell, sent, "pulse");
    settle();
    if (route === "review") return patch(id, { status: "waiting", kind: "move", target: path, note: `Marrow can't read inside this file, and Prism isn't sure enough to sort it alone. Approve to move it into ${folder}.` });
    setTab(1);
    if (route === "snooze") return patch(id, { status: "Left alone", kind: "move", by: "Pulse", target: `~/Downloads/${file.name}`, note: "This download isn't finished, so Pulse left it where it is." });
    patch(id, { status: "Sorted", kind: "move", by: `Pulse, ${sure}`, target: path, note: `Prism is ${sure} this is a chore, with no deadline and nobody waiting on it. Pulse puts it in ${folder} without asking.` });
  }

  /** Starts a draft from words, a file or a recording. Returns whether it was taken, so a refused one can keep its text.
      Nothing is uploaded before the reader has said yes to what leaves the device. */
  function send(sent: Capture): boolean {
    const { text, file = null } = sent;
    if (running.current || (!text && !file)) return false;
    if (!consented) {
      setNotice("Nothing is uploaded until you agree to it - see the consent line above the queue.");
      return false;
    }
    if (file && file.size > MAX_FILE_BYTES && (text || sortOf(file.name).reader !== "none")) {
      setNotice("Files here can be 4 MB. The Mac app takes up to 100 MB.");
      return false;
    }
    stopSpeaking();
    const id = nextId.current++;
    const badge = !file ? "PROMPT" : audioType(file.name) ? "VOICE" : !text ? "PULSE" : /\.pdf$/i.test(file.name) ? "PDF" : "FILE";
    setItems((all) => [{ id, badge, kind: "draft", status: "working", title: file?.name ?? clipped(text, 80), fileName: file?.name ?? "", extract: "", target: "", by: "", steps: [], note: "" }, ...all]);
    setNotice("");
    setOpenId(id);
    setTab(0);
    captures.current.set(id, sent);
    void work(id);
    return true;
  }

  /** Opens a draft that is waiting. With none, it puts the recorded run of the sample circular in the queue, so nothing is called. */
  function openSome() {
    if (open?.status === "waiting" && open.artifact) return;
    const waiting = items.find((t) => t.status === "waiting" && t.artifact);
    if (waiting) return select(waiting.id);
    const { title, body, steps } = recorded.run;
    const id = nextId.current++;
    stopSpeaking();
    settle();
    setItems((all) => [{ id, badge: "PDF", kind: "draft", status: "waiting", title, fileName: steps[0].input, extract: "", target: targetOf(id, title), by: "", steps: steps as Step[], note: "", artifact: artifactOf({ title, body }) }, ...all]);
    setOpenId(id);
    setTab(0);
    setNotice("A recorded draft of the sample circular. Changes you make to it are live.");
  }

  async function work(id: number) {
    const sent = captures.current.get(id);
    if (!sent || running.current) return;
    const { text, file } = sent;
    const tell: Tell = (event) => patch(id, (t) => ({ steps: advance(t.steps, event) }));
    running.current = true;
    setBusy(true);
    patch(id, { status: "working", steps: [], note: "" });
    try {
      if (file && !text && !audioType(file.name)) await pulse(id, tell, { ...sent, file });
      else await draftInto(id, tell, sent);
      captures.current.delete(id);
    } catch (e) {
      tell({ type: "failed", error: words(e) });
      patch(id, { status: "failed", note: words(e) });
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  /** Changes the open draft in place. Returns whether it changed, so a request that failed stays in the bar. */
  async function update(item: Item, request: string): Promise<boolean> {
    if (item.status !== "waiting" || !item.artifact || changing) return false;
    stopSpeaking();
    setNotice("");
    setRefining(true);
    try {
      const { reply, title, body } = await refine({ request, model, ...shown(item.artifact), source: clipped(item.extract, MAX_SOURCE - 1) });
      settle();
      if (body) patch(item.id, (t) => ({ title, artifact: artifactOf({ title, body }), target: targetOf(t.id, title), before: { title: t.title, artifact: t.artifact, target: t.target } }));
      else setNotice(reply);
      return true;
    } catch (e) {
      setNotice(words(e));
      return false;
    } finally {
      setRefining(false);
    }
  }
  const takeBack = (item: Item) => { stopSpeaking(); setNotice(""); patch(item.id, { ...item.before, before: undefined }); };

  async function show(item: Item, to: LangCode) {
    const { artifact } = item;
    if (!artifact || to === artifact.lang || changing) return;
    stopSpeaking();
    setNotice("");
    const put = (draft?: Draft) => patch(item.id, (t) => ({ artifact: { ...t.artifact!, lang: to, versions: { ...t.artifact!.versions, ...(draft && { [to]: draft }) } } }));
    if (artifact.versions[to]) return put();
    setTranslating(to);
    try {
      // Always from the version that was written. Translating a translation would drift.
      const draft = await translate({ ...artifact.versions[artifact.first]!, to });
      settle();
      put(draft);
    } catch (e) {
      setNotice(`${languageName(to)}: ${words(e)}`);
    } finally {
      setTranslating(null);
    }
  }

  async function listen(item: Item) {
    if (!item.artifact) return;
    stopSpeaking();
    const { lang } = item.artifact;
    const { title, body } = shown(item.artifact);
    const me = { audio: new Audio(SILENCE), stop: new AbortController() };
    player.current = me;
    setSpeaking(true);
    void me.audio.play().catch(() => {});
    try {
      for (const piece of spokenPieces(title, body)) {
        const key = `${lang} ${piece}`;
        const sound = sounds.current.get(key) ?? (await speak(piece, lang, me.stop.signal));
        sounds.current.set(key, sound);
        const url = URL.createObjectURL(sound);
        try {
          me.audio.src = url;
          await me.audio.play();
          await new Promise((done, fail) => {
            me.audio.onended = done;
            me.audio.onerror = () => fail(new Error("This browser couldn't play the sound."));
            me.stop.signal.addEventListener("abort", done);
          });
        } finally {
          URL.revokeObjectURL(url);
        }
        if (me.stop.signal.aborted) return;
      }
    } catch (e) {
      if (!me.stop.signal.aborted) setNotice(`Listen: ${words(e)}`);
    }
    if (player.current === me) stopSpeaking();
  }

  function decide(item: Item, approved: boolean) {
    if (item.status !== "waiting" || changing || performance.now() < settledAt.current) return;
    settle();
    stopSpeaking();
    setNotice("");
    patch(item.id, { status: !approved ? "Skipped" : item.kind === "move" ? "Sorted" : "Approved", by: "You", before: undefined });
  }

  const undo = (id: number) => patch(id, (t) => ({ status: "Undone", target: `~/Downloads/${t.fileName}` }));

  return { items, open, tab, model, busy, notice, translating, refining, changing, speaking, consented, agree, revoke, forget, setTab, setModel, select, openSome, send, retry: work, update, takeBack, show, listen, stopSpeaking, decide, undo, say: setNotice };
}

export type Marrow = ReturnType<typeof useMarrow>;
