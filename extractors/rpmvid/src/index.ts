// Ported from Streamflix RpmvidExtractor.kt (Apache-2.0); see NOTICE.
import type { Extractor, Stream } from "@flow-ext/types";
import { decryptJson } from "../../../lib/decrypt.ts";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { isHttpUrl, withDefault } from "../../../lib/page.ts";
import { toStream } from "../../../lib/streams.ts";

type Video = {
  hls?: string;
  hlsVideoTiktok?: string;
  streamingConfig?: string;
  cf?: unknown;
  cfExpire?: string;
  pk?: { k?: string; kx?: string };
  source?: unknown;
  subtitle?: Record<string, string>;
  defaultSubtitle?: { defaultSubtitle?: string };
};

// Ids sit after "#" (player links) or in the last path segment.
const fileId = (u: URL) => (u.hash.length > 1 ? u.hash.slice(1).split("&")[0] : u.pathname.split("/").filter(Boolean).pop());

function decrypt(hex: string): Video {
  const key = flow.config("key");
  const iv = flow.config("iv");
  if (!key || !iv) throw flow.error.parse("rpmvid key/iv missing from config");
  return decryptJson(() => flow.crypto.aesDecrypt({ mode: "cbc", key, iv, data: hex.replace(/[^0-9a-f]/gi, ""), inputEncoding: "hex" }), "rpmvid payload");
}

// TikTok-CDN variant: /hls/ → /hlsmod/<domain>/ plus the `v` param from streamingConfig.
function tiktokPath(v: Video, path: string): string {
  type Config = { adjust?: { Tiktok?: { domain?: string; params?: { v?: string } } } };
  const tiktok = v.streamingConfig ? parseJson<Config>(v.streamingConfig, "rpmvid streamingConfig")?.adjust?.Tiktok : undefined;
  const p = tiktok?.domain && path.startsWith("/hls/") ? path.replace("/hls/", `/hlsmod/${tiktok.domain}/`) : path;
  return tiktok?.params?.v ? `${p}?v=${tiktok.params.v}` : p;
}

function toVideoStream(v: Video, origin: string, label: string): Stream {
  const referer = { Referer: origin };
  if (v.hls) return toStream(`${origin}${v.hls}`, { label, headers: referer });
  if (v.hlsVideoTiktok) return toStream(`${origin}${tiktokPath(v, v.hlsVideoTiktok)}`, { label, headers: referer });
  // Streamflix skips cf links on skyforgeconcepts.shop and falls back to `source`.
  if (typeof v.cf === "string" && v.cf && !v.cf.includes("skyforgeconcepts.shop")) {
    const [t, e] = (v.cfExpire ?? "").split("::");
    const query = v.pk?.k && v.pk.kx ? `?k=${v.pk.k}&kx=${v.pk.kx}` : t && e ? `?t=${t}&e=${e}` : "";
    const s = toStream(`${v.cf}${query}`, { label, headers: { Referer: origin, Origin: origin } });
    // The cf token rotates; the host re-resolves once `e` (unix seconds) passes.
    if (Number(e) > 0) s.expiresAtMs = Number(e) * 1000;
    return s;
  }
  if (isHttpUrl(v.source)) return toStream(v.source, { label, headers: referer });
  throw flow.error.notFound();
}

export default {
  async extract(src) {
    const u = new URL(src.url);
    const id = fileId(u);
    if (!id) throw flow.error.notFound();
    // Newer players only answer the resolver, which points at another host.
    const resolved = await flow.fetch(`${u.origin}/api/public/resolve?file1=${encodeURIComponent(id)}`, { headers: { Referer: u.origin } });
    const r = resolved.status === 200 ? parseJson<{ ok?: boolean; url?: unknown; link2?: unknown }>(resolved.text, "rpmvid resolve") : undefined;
    const target = r?.ok ? [r.url, r.link2].find((t): t is string => typeof t === "string" && t.startsWith("https://")) : undefined;
    if (target) return [{ url: target, label: src.label }];
    const res = await get(`${u.origin}/api/v1/video?id=${encodeURIComponent(id)}&w=1920&h=1080&r=`, { headers: { Referer: u.origin } });
    const v = decrypt(res.text);
    const stream = toVideoStream(v, u.origin, src.label);
    const tracks = Object.entries(v.subtitle ?? {}).flatMap(([label, file]): Array<[string, string]> => (typeof file === "string" && file ? [[file, label]] : []));
    const subtitles = withDefault(tracks, v.defaultSubtitle?.defaultSubtitle);
    if (subtitles.length) stream.subtitles = subtitles;
    return [stream];
  },
} satisfies Extractor;
