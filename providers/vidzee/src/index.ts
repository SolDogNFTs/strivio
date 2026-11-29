// Ported from Streamflix VidzeeExtractor.kt (Apache-2.0); see NOTICE.
import type { Provider } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { fulfilled, stringHeaders, tmdbPath } from "../../../lib/media.ts";
import { toStream } from "../../../lib/streams.ts";

// The legacy encrypted /api/server path is gone; only the direct core API answers.
const SERVERS = ["dcloud", "tik"];

export default {
  async resolve(media) {
    if (!media.tmdb) throw flow.error.notFound();
    const player = flow.config("player_url")!;
    const path = tmdbPath(media);
    const headers = { Referer: `${player}/`, Origin: player };
    return fulfilled(
      SERVERS.map(async (s) => {
        const res = await get(`${flow.config("base_url")}/streams/${path}?s=${s}&e=0`, { headers });
        const data = parseJson<{ url?: unknown; headers?: Record<string, unknown> }>(res.text, "vidzee stream");
        if (typeof data.url !== "string" || !data.url) throw flow.error.notFound();
        return toStream(data.url, { label: `Vidzee ${s}`, headers: { ...headers, ...stringHeaders(data.headers) } });
      }),
    );
  },
} satisfies Provider;
