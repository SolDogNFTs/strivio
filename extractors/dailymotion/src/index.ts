// Ported from Streamflix DailymotionExtractor.kt (Apache-2.0); see NOTICE.
import type { Extractor } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { HEX, randomString } from "../../../lib/random.ts";
import { toStream } from "../../../lib/streams.ts";

const GEO = "https://geo.dailymotion.com";

export default {
  async extract(src) {
    const u = new URL(src.url);
    const id = u.searchParams.get("video") ?? u.pathname.split("/").filter(Boolean).pop();
    if (!id || !/^[a-z0-9]+$/i.test(id)) throw flow.error.notFound();
    const hex = randomString(32, HEX);
    // The embed player's fixed id xtv3w; dmV1st is a random UUIDv4-shaped visitor id.
    const q = new URLSearchParams({
      legacy: "true", "player-id": "xtv3w", is_native_app: "0", app: "com.dailymotion.neon", client_type: "website",
      section_type: "player", component_style: "_", parallelCalls: "1", locale: "en",
      dmV1st: `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20)}`,
      dmTs: String(Math.floor(Date.now() / 1000)), dmViewId: randomString(19, "abcdefghijklmnopqrstuvwxyz0123456789"),
    });
    const res = await get(`${GEO}/video/${id}.json?${q}`, { headers: { Referer: `${GEO}/player/xtv3w.html?` } });
    const url = parseJson<{ qualities?: { auto?: Array<{ url?: string }> } }>(res.text, "dailymotion metadata").qualities?.auto?.[0]?.url;
    if (!url) throw flow.error.notFound();
    return [toStream(url, { label: src.label, headers: { Referer: `${GEO}/` } })];
  },
} satisfies Extractor;
