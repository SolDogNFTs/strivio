// Ported from Streamflix StreamtapeExtractor.kt (Apache-2.0); see NOTICE.
import type { Extractor } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { toStream } from "../../../lib/streams.ts";

// innerHTML = '<head>' + ('<junk+tail>').substring(n)[.substring(m)]
const BOTLINK = /getElementById\('(?:ro)?botlink'\)\.innerHTML\s*=\s*'([^']*)'\s*\+\s*\('([^']+)'\)((?:\.substring\(\d+\))+)/;

export default {
  async extract(src) {
    const page = await get(src.url);
    const m = BOTLINK.exec(page.text);
    if (!m) throw flow.error.notFound();
    const tail = [...m[3].matchAll(/\d+/g)].reduce((s, [n]) => s.slice(Number(n)), m[2]);
    const query = new URL(m[1] + tail, page.url).search;
    if (!query.includes("token=")) throw flow.error.parse("streamtape botlink");
    const res = await get(`${new URL(page.url).origin}/get_video${query}&stream=1`, { redirect: "manual" });
    const media = res.headers.location;
    if (!media) throw flow.error.notFound();
    return [toStream(new URL(media, page.url).href, { label: src.label, kind: "mp4" })];
  },
} satisfies Extractor;
