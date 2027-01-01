/** Reading a request body with a hard byte cap, so a lying Content-Length cannot be read past. */
import { AppError } from "./sarvam.ts";

/** `req`'s body as at most `max` bytes. One byte more, and the stream is cancelled and refused. */
export async function boundedBytes(req: Request, max: number, message: string): Promise<Buffer> {
  const reader = req.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      try {
        await reader.cancel();
      } catch {}
      throw new AppError(message, 413);
    }
    parts.push(value);
  }
  return Buffer.concat(parts);
}

/** The request again, holding only the bytes that were read, so its form can be parsed safely. */
export async function boundedRequest(req: Request, max: number, message: string): Promise<Request> {
  return new Request("https://marrow.local/bounded", {
    method: "POST",
    headers: { "content-type": req.headers.get("content-type") ?? "application/octet-stream" },
    body: new Uint8Array(await boundedBytes(req, max, message)),
  });
}
