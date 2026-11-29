// Ported from Streamflix TurbovioExtractor.kt (Apache-2.0); see NOTICE.
import type { Extractor } from "@flow-ext/types";
import { decryptJson } from "../../../lib/decrypt.ts";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { toStream } from "../../../lib/streams.ts";
import { toSubtitle } from "../../../lib/subs.ts";

// The player derives these from emoji code points + day + host; slice(0, 32) leaves constants (IV ends in "tu" of turboembed.com).
const KEY = "1d54a1d53c1d56e1d6811d53c1d6831d";
const IV = "1f5101f5dd1f5111f6aa1f6e126a1747";
const aes = { mode: "cbc", key: KEY, keyEncoding: "hex", iv: IV, ivEncoding: "hex" } as const;

type Meta = { data?: { subtitles?: Array<{ url?: string; lang?: string }> } };
type Tracking = { stream?: { tiktok?: string; hls?: string; direct?: string } };

export default {
  async extract(src) {
    const u = new URL(src.url);
    const id = u.pathname.split("/").filter(Boolean).pop();
    if (!id) throw flow.error.notFound();
    const headers = { Referer: `${u.origin}/${id}`, Accept: "application/json, text/plain, */*" };
    // Subtitles are optional, as in the player.
    const subs = await get(`${u.origin}/api/stream?s=${encodeURIComponent(id)}`, { headers })
      .then((r) => parseJson<Meta>(r.text, "turbovio stream").data?.subtitles)
      .catch(() => undefined);
    const c = flow.crypto.aesEncrypt({ ...aes, data: id, outputEncoding: "hex" });
    const res = await get(`${u.origin}/api/stream/tracking?c=${c}`, { headers });
    const tracking = res.headers["x-tracking"];
    if (!tracking) throw flow.error.notFound();
    const s = decryptJson<Tracking>(() => flow.crypto.aesDecrypt({ ...aes, data: tracking, inputEncoding: "hex" }), "turbovio tracking").stream;
    // Same order as the player: tiktok, hls, direct.
    const url = s?.tiktok || s?.hls || s?.direct;
    if (!url) throw flow.error.notFound();
    const subtitles = (Array.isArray(subs) ? subs : []).flatMap((x, i) => (x?.url ? [toSubtitle(x.url, x.lang || `Subtitle ${i + 1}`)] : []));
    return [toStream(url, { label: src.label, kind: "hls", headers: { Referer: `${u.origin}/` }, subtitles })];
  },
} satisfies Extractor;
