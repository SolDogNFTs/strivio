// Ported from Streamflix OkruExtractor.kt (Apache-2.0); see NOTICE.
import type { Extractor } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { toStream } from "../../../lib/streams.ts";

type Metadata = { videos?: Array<{ name?: string; url?: string }> };

const HEIGHTS: Record<string, number> = { ultra: 2160, quad: 1440, full: 1080, hd: 720, sd: 480, low: 360, lowest: 240, mobile: 144 };

export default {
  async extract(src) {
    const id = /\/video(?:embed)?\/(\d+)/.exec(src.url)?.[1];
    if (!id) throw flow.error.notFound();
    const page = await get(`https://ok.ru/videoembed/${id}`, { headers: { Referer: "https://ok.ru/" } });
    const options = flow.html.select(page.text, "div[data-options]", { attr: "data-options" })[0];
    if (!options) throw flow.error.notFound();
    const raw = parseJson<{ flashvars?: { metadata?: Metadata | string } }>(options, "okru options").flashvars?.metadata;
    const meta = typeof raw === "string" ? parseJson<Metadata>(raw, "okru metadata") : raw;
    const streams = (meta?.videos ?? []).flatMap((v) => {
      if (!v.url?.startsWith("https://")) return [];
      const s = toStream(v.url, { label: src.label, kind: "mp4", headers: { Referer: "https://ok.ru/" } });
      const height = HEIGHTS[v.name ?? ""];
      if (height) s.height = height;
      return [s];
    });
    if (!streams.length) throw flow.error.notFound();
    return streams.reverse();
  },
} satisfies Extractor;
