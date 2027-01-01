/** What a file's bytes say it is, read without a parser library and without decompressing anything. */

/** A `/Type /Page` page object, as long as nothing follows the word. */
const PAGE_OBJECT = "/Type";

function latin(bytes: Uint8Array, at: number, word: string): boolean {
  if (at < 0 || at + word.length > bytes.length) return false;
  for (let i = 0; i < word.length; i++) if (bytes[at + i] !== word.charCodeAt(i)) return false;
  return true;
}

/** Where `word` appears in `bytes`, from `from` on. */
function indexOfWord(bytes: Uint8Array, word: string, from: number): number {
  outer: for (let i = Math.max(0, from); i <= bytes.length - word.length; i++) {
    for (let j = 0; j < word.length; j++) if (bytes[i + j] !== word.charCodeAt(j)) continue outer;
    return i;
  }
  return -1;
}

export type PdfReport = { isPdf: boolean; encrypted: boolean; /** null when the pages hide in compressed object streams. */ pages: number | null };

/**
 * Counts the page objects a PDF declares, reading its structure and skipping every
 * `stream … endstream` region, where compressed object streams hide their pages. Nothing is
 * decompressed: the count covers only what the file states in plain sight, which is why it can
 * come back `null` rather than a made-up number.
 */
export function inspectPdf(bytes: Uint8Array): PdfReport {
  const isPdf = latin(bytes, 0, "%PDF-");
  if (!isPdf) return { isPdf: false, encrypted: false, pages: null };
  // Regions outside streams, where the object dictionary lives.
  let encrypted = false;
  let pageObjects = 0;
  let declared = 0;
  let at = 0;
  for (;;) {
    const next = nextStreamBoundary(bytes, at);
    const outside = next ? next.start : bytes.length;
    for (let i = at; i < outside; i++) {
      if (!encrypted && latin(bytes, i, "/Encrypt")) encrypted = true;
      if (!latin(bytes, i, "/Type") || bytes[i + "/Type".length] !== 32) continue;
      let j = i + "/Type".length + 1;
      while (j < bytes.length && (bytes[j] === 32 || bytes[j] === 9)) j++;
      if (!latin(bytes, j, "/Page")) continue;
      const after = bytes[j + "/Page".length];
      if (after && ((after >= 65 && after <= 90) || (after >= 97 && after <= 122) || (after >= 48 && after <= 57))) {
        // "/Pages": the page tree states its whole size in /Count; take the largest it admits.
        for (let k = j; k < Math.min(outside, j + 400); k++) {
          if (!latin(bytes, k, "/Count")) continue;
          const num = numberAfter(bytes, k + "/Count".length, outside);
          if (num !== null && num > declared) declared = num;
        }
        continue;
      }
      pageObjects += 1;
    }
    if (!next) break;
    at = next.end;
  }
  return { isPdf, encrypted, pages: declared || (pageObjects ? pageObjects : null) };
}

/** Where the next `stream … endstream` region starts and ends, or null when none is left. */
function nextStreamBoundary(bytes: Uint8Array, from: number): { start: number; end: number } | null {
  for (let i = from; i < bytes.length - 6; i++) {
    if (!latin(bytes, i, "stream")) continue;
    // "endstream" holds the word too; only a bare "stream" opens a region.
    if (latin(bytes, i - 3, "end")) continue;
    let body = i + "stream".length;
    if (bytes[body] === 13) body += 1;
    if (bytes[body] === 10) body += 1;
    const end = indexOfWord(bytes, "endstream", body);
    if (end === -1) return null;
    return { start: body, end: end + "endstream".length };
  }
  return null;
}

/** The whole number after `at`, with its spaces, or null. */
function numberAfter(bytes: Uint8Array, at: number, end: number): number | null {
  let i = at;
  while (i < end && (bytes[i] === 32 || bytes[i] === 9)) i++;
  let made = 0;
  let digits = 0;
  while (i < end && bytes[i] >= 48 && bytes[i] <= 57) {
    made = made * 10 + (bytes[i] - 48);
    digits += 1;
    i += 1;
  }
  return digits ? made : null;
}

/** The picture format the first bytes declare, or null when they declare none of ours. */
export function imageKind(bytes: Uint8Array): "png" | "jpeg" | "tiff" | null {
  if (bytes.length > 8 && bytes[0] === 0x89 && latin(bytes, 1, "PNG")) return "png";
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (bytes.length > 4 && ((latin(bytes, 0, "II") && bytes[2] === 42 && bytes[3] === 0) || (bytes[0] === 77 && bytes[1] === 77 && bytes[2] === 0 && bytes[3] === 42))) return "tiff";
  return null;
}

/** The recording format the first bytes declare, or null when they declare none of ours. */
export function audioKind(bytes: Uint8Array): "wav" | "mp3" | "mp4" | null {
  if (bytes.length > 12 && latin(bytes, 0, "RIFF") && latin(bytes, 8, "WAVE")) return "wav";
  if (bytes.length > 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) return "mp3";
  if (bytes.length > 3 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) return "mp3";
  if (bytes.length > 12 && latin(bytes, 4, "ftyp")) return "mp4";
  return null;
}

/** How long a `.wav` says it is, in seconds, or null when its chunks don't add up. */
export function wavSeconds(bytes: Uint8Array): number | null {
  if (audioKind(bytes) !== "wav") return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 12;
  let fmt: { format: number; rate: number; byteRate: number } | null = null;
  let dataBytes = 0;
  while (at + 8 <= bytes.length) {
    const id = String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
    const size = view.getUint32(at + 4, true);
    if (id === "fmt " && size >= 16 && at + 8 + 16 <= bytes.length) {
      fmt = { format: view.getUint16(at + 8, true), rate: view.getUint32(at + 12, true), byteRate: view.getUint32(at + 16, true) };
    } else if (id === "data") {
      dataBytes = size;
    }
    at += 8 + size + (size % 2);
  }
  if (!fmt || !dataBytes) return null;
  const supported = (fmt.format === 1 || fmt.format === 3) && fmt.rate >= 8_000 && fmt.rate <= 48_000 && fmt.byteRate > 0;
  if (!supported) return null;
  return dataBytes / fmt.byteRate;
}

const MP3_BITRATES: [number[], number[]] = [
  // MPEG1 Layer III, then MPEG2 and MPEG2.5 Layer III, in kbit/s; index 0 and 15 are not used.
  [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0],
  [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0],
];
const MP3_RATES: [number[], number[], number[]] = [
  [44_100, 48_000, 32_000],
  [22_050, 24_000, 16_000],
  [11_025, 12_000, 8_000],
];

/** How long an MP3 is likely to be, from its first frame's rate, or null when it can't be read. */
export function mp3Seconds(bytes: Uint8Array): number | null {
  let at = 0;
  if (bytes.length > 10 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    const size = ((bytes[6] & 0x7f) << 21) | ((bytes[7] & 0x7f) << 14) | ((bytes[8] & 0x7f) << 7) | (bytes[9] & 0x7f);
    at = 10 + size;
  }
  while (at < bytes.length - 4 && bytes[at] !== 0xff) at += 1;
  if (at > bytes.length - 4) return null;
  const versionBits = (bytes[at + 1] >> 3) & 3;
  const layerBits = (bytes[at + 1] >> 1) & 3;
  if (layerBits !== 1) return null; // Layer III only: the memo formats Saaras takes.
  const family = versionBits === 3 ? 0 : 1;
  const rateRow = versionBits === 3 ? 0 : versionBits === 2 ? 1 : 2;
  const kbps = MP3_BITRATES[family][(bytes[at + 2] >> 4) & 15];
  const rate = MP3_RATES[rateRow][(bytes[at + 2] >> 2) & 3];
  if (!kbps || !rate) return null;
  return (bytes.length * 8) / (kbps * 1000);
}

/** How long an `.m4a`/`.mp4` says it is, from its movie header, or null. */
export function mp4Seconds(bytes: Uint8Array): number | null {
  const at = indexOfWord(bytes, "mvhd", 0);
  if (at < 0 || at + 24 > bytes.length) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes[at + 4] !== 0) return null; // version 1 boxes keep 8-byte times; leave them alone
  const timescale = view.getUint32(at + 16);
  const duration = view.getUint32(at + 20);
  if (!timescale) return null;
  return duration / timescale;
}

/** Whether the bytes are a whole WAVE file a browser can play: a RIFF header whose declared
    chunks all fit, with a sound format we know. A bare `RIFF....WAVE` header is not enough. */
export function soundWav(bytes: Uint8Array): boolean {
  if (bytes.length < 44 || !latin(bytes, 0, "RIFF") || !latin(bytes, 8, "WAVE")) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const riffSize = view.getUint32(4, true);
  if (riffSize < 36 || 8 + riffSize > bytes.length) return false;
  let at = 12;
  let fmt = false;
  let data = false;
  while (at + 8 <= Math.min(bytes.length, 8 + riffSize)) {
    const id = String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
    const size = view.getUint32(at + 4, true);
    if (at + 8 + size > bytes.length) return false;
    if (id === "fmt ") {
      if (size < 16) return false;
      const format = view.getUint16(at + 8, true);
      const channels = view.getUint16(at + 10, true);
      const rate = view.getUint32(at + 12, true);
      const bits = view.getUint16(at + 22, true);
      const playable = (format === 1 || format === 3) && channels >= 1 && channels <= 2 && rate >= 8_000 && rate <= 96_000 && (bits === 8 || bits === 16 || bits === 24 || bits === 32);
      if (!playable) return false;
      fmt = true;
    }
    if (id === "data" && size === 0) return false;
    if (id === "data") data = true;
    at += 8 + size + (size % 2);
  }
  return fmt && data;
}

/** The pixels a PNG or JPEG declares, or null when this format's size isn't worth parsing here. */
export function imagePixels(bytes: Uint8Array): number | null {
  const kind = imageKind(bytes);
  if (kind === "png" && bytes.length >= 24) {
    const width = (bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19];
    const height = (bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23];
    return width > 0 && height > 0 ? width * height : null;
  }
  if (kind === "jpeg") {
    let at = 2;
    while (at + 9 < bytes.length) {
      if (bytes[at] !== 0xff) return null;
      const marker = bytes[at + 1];
      const size = (bytes[at + 2] << 8) | bytes[at + 3];
      // SOF0–SOF15 carry the size, except DHT (C4), JPG (C8) and DAC (CC).
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        const height = (bytes[at + 5] << 8) | bytes[at + 6];
        const width = (bytes[at + 7] << 8) | bytes[at + 8];
        return width > 0 && height > 0 ? width * height : null;
      }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        at += 2;
        continue;
      }
      at += 2 + size;
    }
  }
  return null;
}
