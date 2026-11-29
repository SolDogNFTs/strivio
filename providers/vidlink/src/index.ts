// Ported from Streamflix VidLinkExtractor.kt (Apache-2.0); see NOTICE.
import type { Provider } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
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
    // dash-hevc is the environment under which the API returns a playlist instead of per-quality files.
    const res = await get(`${base}/api/b/${path}?multiLang=1`, { headers: { ...headers, "X-Playback-Environment": "dash-hevc" } });
    const stream = parseJson<Api>(res.text, "vidlink api")?.stream;
    if (typeof stream?.playlist !== "string" || !stream.playlist) throw flow.error.notFound();
    const subtitles = (stream.captions ?? []).flatMap((c) =>
      typeof c.url === "string" ? [toSubtitle(c.url, typeof c.language === "string" ? c.language : undefined)] : [],
    );
    const s = toStream(stream.playlist, {
      label: "VidLink",
      kind: stream.deliveryType === "dash" ? "dash" : stream.deliveryType === "hls" ? "hls" : undefined,
      headers: { ...headers, ...stringHeaders(stream.playlistHeaders) },
      subtitles,
    });
    return [typeof stream.expiresAt === "number" ? { ...s, expiresAtMs: stream.expiresAt * 1000 } : s];
  },
} satisfies Provider;
