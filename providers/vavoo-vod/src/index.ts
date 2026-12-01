// Ported from Streamflix VavooVodProvider.kt and VavooMhubV2.kt (Apache-2.0); see NOTICE.
import type { Provider, Source } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { langCode } from "../../../lib/lang.ts";
import { uniqueBy } from "../../../lib/sources.ts";

type Item = { url?: string; name?: string; quality?: string; languages?: string[] };

// The site's public MediaHub addon (`/vod/mhub-addon.json`) serves sources for every language, each tagged.
export default {
  async resolve(media) {
    if (!media.tmdb) throw flow.error.notFound();
    const id = media.kind === "movie" ? `video/tmdb:${media.tmdb}` : `series/tmdb:${media.tmdb}:${media.season}:${media.episode}`;
    const res = await get(`${flow.config("base_url")}/vod/source/${id}.json`);
    const items = parseJson<{ sources?: Item[] }>(res.text, "vavoo sources").sources;
    const sources = (items ?? []).flatMap((s): Source[] => {
      // Dood's CDN sends ~30 KB/s per connection, too slow for any player to start.
      if (!s.url?.startsWith("https://") || new URL(s.url).hostname.startsWith("dood.")) return [];
      const src: Source = { url: s.url, label: `Vavoo ${s.name ?? ""} ${s.quality ?? ""}`.trim() };
      const langs = (Array.isArray(s.languages) ? s.languages : []).flatMap((l) => (typeof l === "string" && langCode(l)) || []);
      if (langs.length) src.audioLangs = langs;
      return [src];
    });
    return uniqueBy(sources, (s) => s.url);
  },
} satisfies Provider;
