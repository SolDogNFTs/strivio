// Ported from Streamflix VideoSibNet.kt (Apache-2.0); see NOTICE.
import type { Extractor } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { toStream } from "../../../lib/streams.ts";

const REFERER = "https://video.sibnet.ru/";

export default {
  async extract(src) {
    const page = await get(src.url, { headers: { Referer: REFERER, Accept: "text/html" } });
    const script = flow.html.select(page.text, "script", { text: true }).find((s) => s.includes("player.src"));
    const file = script && /src:\s*"([^"]+)"/.exec(script)?.[1];
    if (!file) throw flow.error.notFound();
    return [toStream(new URL(file, REFERER).href, { label: src.label, headers: { Referer: REFERER } })];
  },
} satisfies Extractor;
