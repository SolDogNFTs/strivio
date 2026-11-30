// Ported from Streamflix VidLinkExtractor.kt (Apache-2.0); see NOTICE.
import type { Provider } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { list, num, parseJson } from "../../../lib/json.ts";
import { stringHeaders } from "../../../lib/media.ts";
import { toStream } from "../../../lib/streams.ts";
import { toSubtitle } from "../../../lib/subs.ts";

type Api = {
  stream?: {
    playlist?: unknown;
    deliveryType?: unknown;
    playlistHeaders?: Record<string, unknown>;
    expiresAt?: unknown;
    captions?: Array<{ url?: unknown; language?: unknown }>;
    playbackMetadata?: { codecName?: unknown; resolutions?: unknown[]; size?: unknown };
  };
} | null;

const NONCE = "00".repeat(24);

// Token = base64url(nonce ‖ secretbox(utf8(id) ‖ u64be(now + 120 s))) under the site's public key, zero nonce.
function token(id: number): string {
  const msg = [...String(id)].map((c) => c.charCodeAt(0).toString(16)).join("") + (Math.floor(Date.now() / 1000) + 120).toString(16).padStart(16, "0");
  const box = flow.crypto.secretbox({ key: flow.config("key")!, keyEncoding: "hex", nonce: NONCE, nonceEncoding: "hex", data: msg, inputEncoding: "hex", outputEncoding: "hex" });
  return flow.base64.encode(NONCE + box, { inputEncoding: "hex", urlSafe: true, pad: false });
}

export default {
  async resolve(media) {
    if (!media.tmdb) throw flow.error.notFound();
    const base = flow.config("base_url")!;
    const path = media.kind === "movie" ? `movie/${token(media.tmdb)}` : `tv/${token(media.tmdb)}/${media.season}/${media.episode}`;
    const headers = { Referer: `${base}/`, Origin: base };
    const api = async (env: string) =>
      parseJson<Api>((await get(`${base}/api/b/${path}?multiLang=1`, { headers: { ...headers, "X-Playback-Environment": env } })).text, "vidlink api")?.stream;
    // "hls" gives the H.264 playlist if the site has one, else MP4 files the CDN rejects; then only HEVC DASH is left.
    let stream = await api("hls");
    if (typeof stream?.playlist !== "string") stream = await api("dash-hevc");
    if (typeof stream?.playlist !== "string" || !stream.playlist) throw flow.error.notFound();
    const subtitles = (stream.captions ?? []).flatMap((c) =>
      typeof c.url === "string" ? [toSubtitle(c.url, typeof c.language === "string" ? c.language : undefined)] : [],
    );
    const meta = stream.playbackMetadata;
    const heights = list(meta?.resolutions);
    // A single resolution means a single-rendition playlist, so its height and size are known up front.
    const single = heights.length === 1;
    const s = toStream(stream.playlist, {
      label: meta?.codecName === "hevc" ? "VidLink HEVC" : "VidLink",
      kind: stream.deliveryType === "dash" ? "dash" : stream.deliveryType === "hls" ? "hls" : undefined,
      headers: { ...headers, ...stringHeaders(stream.playlistHeaders) },
      subtitles,
      height: single ? num(heights[0]) : undefined,
      sizeBytes: single ? num(meta?.size) : undefined,
    });
    return [typeof stream.expiresAt === "number" ? { ...s, expiresAtMs: stream.expiresAt * 1000 } : s];
  },
} satisfies Provider;
