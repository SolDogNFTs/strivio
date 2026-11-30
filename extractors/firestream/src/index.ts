// Ported from Streamflix FirestreamExtractor.kt (Apache-2.0); see NOTICE.
import type { Extractor } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { toStream } from "../../../lib/streams.ts";
import { toSubtitle } from "../../../lib/subs.ts";

type Signed = { signedVideoUrl?: string | null; signedVideoSdUrl?: string | null };
type VideoData = { video?: Signed & { subtitles?: Array<{ url?: string; label?: string; language?: string; default?: boolean }> } };

// The player's HD/SD switch: two separate signed playlists.
const signed = (s?: Signed) => [s?.signedVideoUrl, s?.signedVideoSdUrl].filter((u): u is string => typeof u === "string" && u !== "");

export default {
  async extract(src) {
    const slug = new URL(src.url).pathname.split("/").filter(Boolean).pop();
    if (!slug) throw flow.error.notFound();
    // firestream.to redirects to its current mirror; the token blob is one-time, so the page is always fetched fresh.
    const page = await get(src.url, { headers: { Referer: `${new URL(src.url).origin}/` } });
    const origin = new URL(page.url).origin;
    const doc = flow.html.parse(page.text);
    const raw = doc.select("#video-data", { text: true })[0]?.trim();
    if (!raw) throw flow.error.notFound();
    const video = parseJson<VideoData>(raw, "firestream video-data").video;
    if (!video) throw flow.error.notFound();
    let urls = signed(video);
    if (!urls.length) {
      const blob = doc.select("#token-blob", { text: true })[0]?.trim();
      if (!blob) throw flow.error.notFound();
      const res = await get(`${origin}/api/videos/${slug}/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", Origin: origin, Referer: page.url },
        body: JSON.stringify({ blob }),
      });
      urls = signed(parseJson<Signed>(res.text, "firestream resolve"));
    }
    if (!urls.length) throw flow.error.notFound();
    const subtitles = (video.subtitles ?? []).flatMap((s) => (s.url ? [toSubtitle(new URL(s.url, origin).href, s.label ?? s.language, s.default)] : []));
    return urls.map((url, i) => toStream(url, { label: i ? `${src.label} SD` : src.label, subtitles }));
  },
} satisfies Extractor;
