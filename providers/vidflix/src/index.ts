// Ported from Streamflix VidflixExtractor.kt (Apache-2.0); see NOTICE.
import type { Provider, Stream } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { fulfilled, tmdbPath } from "../../../lib/media.ts";
import { webUrl } from "../../../lib/sources.ts";
import { toStream } from "../../../lib/streams.ts";
import { toSubtitle } from "../../../lib/subs.ts";

type Answer = { result?: boolean; sources?: Array<{ url?: unknown; tracks?: Array<{ file?: unknown; label?: unknown }> }> };

// The player's server keys; it skips "p9fx" (HEVC-only) on players without HEVC, and so do we.
const SERVERS: Array<[string, string]> = [["h5kq", "Titan"], ["x9pv", "Helix"], ["w7dn", "Orion"], ["b4tz", "Nova"], ["c7hw", "Atlas"], ["d2lx", "Lyra"], ["vjej", "Zenith"]];

export default {
  async resolve(media) {
    if (!media.tmdb) throw flow.error.notFound();
    const base = flow.config("base_url")!;
    const path = tmdbPath(media);
    // The API answers "Forbidden" without the page Referer; the key is the site's own, from its player bundle.
    const headers = { Referer: `${base}/${path}`, "x-player-key": flow.config("player_key")! };
    return fulfilled(
      SERVERS.map(async ([key, name]): Promise<Stream> => {
        const res = await get(`${base}/api/vidora/v1/${path}?source=${key}`, { headers });
        const src = parseJson<Answer>(res.text, "vidflix api").sources?.[0];
        const url = src && webUrl(src.url);
        if (!url) throw flow.error.notFound();
        const subtitles = (src.tracks ?? []).flatMap((t) => {
          const file = webUrl(t.file);
          return file ? [toSubtitle(file, typeof t.label === "string" ? t.label : undefined)] : [];
        });
        return toStream(url, { label: `Vidflix ${name}`, kind: "hls", headers: { Referer: `${base}/` }, subtitles });
      }),
    );
  },
} satisfies Provider;
