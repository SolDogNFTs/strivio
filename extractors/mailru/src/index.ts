// Ported from Streamflix MailRuExtractor.kt (Apache-2.0); see NOTICE.
import type { Extractor } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { toStream } from "../../../lib/streams.ts";

export default {
  async extract(src) {
    const id = /embed\/(-?\d+)/.exec(src.url)?.[1];
    if (!id) throw flow.error.notFound();
    const res = await get(`https://my.mail.ru/+/video/meta/${id}?ext=1&_=${Date.now()}`);
    const videos = parseJson<{ videos?: Array<{ key?: string; url?: string }> }>(res.text, "mailru meta").videos ?? [];
    const streams = videos.flatMap((v) => {
      if (!v.url) return [];
      const s = toStream(new URL(v.url, "https://my.mail.ru").href, { label: src.label, kind: "mp4" });
      const height = parseInt(v.key ?? "");
      if (height) s.height = height;
      return [s];
    });
    if (!streams.length) throw flow.error.notFound();
    return streams;
  },
} satisfies Extractor;
