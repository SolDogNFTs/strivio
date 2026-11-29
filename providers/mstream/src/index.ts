// Ported from Streamflix MStreamProvider.kt and MoflixExtractor.kt (Apache-2.0); see NOTICE.
import type { Provider, Source } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";

type Video = { name?: string; src?: string; language?: string; premium_locked?: boolean };
type Page = { title?: { id?: number | string; videos?: Video[] }; episode?: { videos?: Video[] } };

async function page(url: string, referer: string): Promise<Page> {
  const res = await get(url, { headers: { Referer: referer } });
  return parseJson(res.text, "moflix api");
}

// MTDb titles are addressable as base64("tmdb|movie|<id>") or base64("tmdb|series|<id>").
export default {
  async resolve(media) {
    if (!media.tmdb) throw flow.error.notFound();
    const base = flow.config("base_url");
    const ref = `${base}/`;
    const titles = `${base}/api/v1/titles`;
    const key = (kind: string) => flow.base64.encode(`tmdb|${kind}|${media.tmdb}`);
    let videos: Video[] | undefined;
    if (media.kind === "movie") {
      videos = (await page(`${titles}/${key("movie")}?loader=titlePage`, ref)).title?.videos;
    } else {
      const id = (await page(`${titles}/${key("series")}?loader=titlePage`, ref)).title?.id;
      if (id === undefined) throw flow.error.notFound();
      videos = (await page(`${titles}/${id}/seasons/${media.season}/episodes/${media.episode}?loader=episodePage`, ref)).episode?.videos;
    }
    // The site's own premium player redirects to a login.
    return (videos ?? []).flatMap((v): Source[] => {
      if (!v.src?.startsWith("https://") || v.premium_locked || v.src.includes("/premium-player/")) return [];
      const s: Source = { url: v.src, label: `Moflix ${new URL(v.src).hostname} (${v.name ?? "Mirror"})` };
      if (v.language) s.audioLangs = [v.language];
      return [s];
    });
  },
} satisfies Provider;
