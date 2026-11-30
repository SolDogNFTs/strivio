// Ported from Streamflix NekostreamExtractor.kt (Apache-2.0); see NOTICE.
import type { Extractor, Skip, Stream } from "@flow-ext/types";
import { decryptJson } from "../../../lib/decrypt.ts";
import { get, XHR } from "../../../lib/http.ts";
import { num, parseJson } from "../../../lib/json.ts";
import { originHeaders } from "../../../lib/page.ts";
import { toStream } from "../../../lib/streams.ts";
import { toSubtitle } from "../../../lib/subs.ts";

type Key = { key: string; iv: string };
type Sources = {
  sources?: { file?: string };
  enc?: string;
  tracks?: Array<{ file?: string; label?: string; kind?: string; default?: boolean }>;
  intro?: { start?: unknown; end?: unknown };
  outro?: { start?: unknown; end?: unknown };
};

const seed = (name: string, text: string) => new RegExp(`"${name}"\\s*,\\s*"[A-Z_]+"\\s*\\]\\s*,\\s*"([^"]+)"`).exec(text)?.[1];

// The player's seeds are zero-padded to AES-256 key / 16-byte IV; payloads are unpadded base64url.
const decrypt = (data: string, k: Key) =>
  flow.crypto.aesDecrypt({ mode: "cbc", key: k.key.padEnd(32, "\0").slice(0, 32), iv: k.iv.padEnd(16, "\0").slice(0, 16), data, inputEncoding: "base64url" }).trim();

// Decrypted URLs sometimes arrive with a damaged scheme separator, e.g. "httpsL/host/…".
const repair = (url: string) => url.replace(/^(?!https?:\/\/)(https?)[^/]*\/+/i, "$1://");

function segment(uri: string, k: Key): string {
  const token = /\/segment\/([\w-]+)/.exec(uri)?.[1];
  if (token) {
    try {
      const real = repair(decrypt(token, k));
      if (/^https?:\/\//.test(real)) return real;
    } catch {
      // Not one of ours: keep the URI.
    }
  }
  return repair(uri);
}

async function playerKey(page: string, pageUrl: string): Promise<Key | undefined> {
  const origin = new URL(pageUrl).origin;
  const scripts = [...page.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)].map((m) => new URL(m[1], pageUrl)).filter((u) => u.origin === origin);
  for (const u of scripts) {
    const js = (await get(u.href, { headers: { Referer: pageUrl } })).text;
    const key = seed("trustAesKey", js);
    const iv = seed("trustAesIv", js);
    if (key && iv) return { key, iv };
  }
}

export default {
  async extract(src) {
    const pageUrl = src.url;
    const u = new URL(pageUrl);
    // The player page is empty without a Referer; its own origin is accepted.
    const page = (await get(pageUrl, { headers: { Referer: src.headers?.Referer ?? `${u.origin}/` } })).text;
    const id = /id=["']megaplay-player["'][^>]*data-id=["']([^"']+)/.exec(page)?.[1] ?? /data-id=["']([^"']+)["'][^>]*id=["']megaplay-player["']/.exec(page)?.[1];
    if (!id) throw flow.error.notFound();
    const query = new URLSearchParams({ id });
    const type = /type:\s*['"]([^'"]+)/.exec(page)?.[1];
    if (type) query.set("type", type);
    const s = u.searchParams.get("s");
    if (s) query.set("s", s);
    let data: Sources = {};
    let failure: unknown;
    // getSourcesNew replaced getSources; older records still answer only on the legacy one.
    for (const endpoint of ["getSourcesNew", "getSources"]) {
      try {
        data = parseJson((await get(`${u.origin}/stream/${endpoint}?${query}`, { headers: { ...XHR, Accept: "application/json, text/javascript, */*; q=0.01", Referer: pageUrl } })).text, "nekostream sources");
        if (data.sources?.file || data.enc) break;
      } catch (e) {
        failure = e;
      }
    }
    if (!data.sources?.file && !data.enc && failure) throw failure;
    const tcdn = s?.toLowerCase() === "tcdn";
    let file = data.sources?.file;
    const key = file && !tcdn ? undefined : await playerKey(page, pageUrl);
    if (!file && data.enc && key) {
      const plain = decryptJson<{ file?: string; url?: string }>(() => decrypt(data.enc!, key), "nekostream sources");
      file = plain.file || plain.url;
    }
    if (!file) throw flow.error.notFound();
    const subtitles = (data.tracks ?? []).flatMap((t) => (!t.file || (t.kind && t.kind !== "captions") ? [] : [toSubtitle(t.file, t.label || "Subtitle", t.default)]));
    const stream: Stream = toStream(repair(file.trim()), { label: src.label, headers: originHeaders(pageUrl), subtitles });
    // Seconds; titles without marks answer {start: 0, end: 0}.
    const skips = (["intro", "outro"] as const).flatMap((kind): Skip[] => {
      const start = num(data[kind]?.start) ?? 0;
      const end = num(data[kind]?.end) ?? 0;
      return end > start ? [{ kind, startMs: start * 1000, endMs: end * 1000 }] : [];
    });
    if (skips.length) stream.skips = skips;
    if (tcdn) {
      // The tcdn servers wrap each TS segment in a 252-byte image header and fail over to mirror CDNs.
      const mirror = flow.config("mirrorHost")!;
      const proxy = flow.config("proxyHost")!;
      stream.playback = {
        hook: key,
        stripPrefix: { bytes: 252, hosts: ["ibyteimg.com", "tiktokcdn.com", "ipstatp.com", proxy] },
        fallbacks: [
          { match: String.raw`^https?://(?:fetch\.nexabloom\.top|ncdn\.imgnex\.top)/anime(/.*)$`, replace: `https://${mirror}$1` },
          { match: String.raw`^https?://((?:[^/?]+\.)?tiktokcdn\.com)([^?]*)\?(.*)$`, replace: `https://${proxy}$2?$3&domain=$1` },
          { match: String.raw`^https?://((?:[^/?]+\.)?tiktokcdn\.com)([^?]*)$`, replace: `https://${proxy}$2?domain=$1` },
        ],
      };
    }
    return [stream];
  },
  playlist(text, { hook }) {
    const k = hook as Key;
    return text
      .split("\n")
      .map((line) => (line.startsWith("#") ? line.replace(/URI="([^"]+)"/g, (_, uri: string) => `URI="${segment(uri, k)}"`) : line.trim() ? segment(line.trim(), k) : line))
      .join("\n");
  },
} satisfies Extractor;
