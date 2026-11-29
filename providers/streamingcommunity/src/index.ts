// Ported from Streamflix StreamingCommunityProvider.kt (Apache-2.0); see NOTICE.
import type { Media, Provider, Source } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { pageProps } from "../../../lib/inertia.ts";
import { parseJson } from "../../../lib/json.ts";
import { pickBest, searchTitles } from "../../../lib/title.ts";

type Hit = { id: number; slug: string; name: string; type: string; last_air_date?: string; sub_ita?: number };
type Props = { title?: { tmdb_id?: number }; loadedSeason?: { episodes?: Array<{ id: number; number: number | string }> } };

async function search(base: string, lang: string, media: Media): Promise<Hit | undefined> {
  for (const q of searchTitles(media, lang)) {
    const res = await get(`${base}/${lang}/search?q=${encodeURIComponent(q)}&lang=${lang}`, { headers: { Accept: "application/json" } });
    const hits = parseJson<{ data?: Hit[] }>(res.text, "streamingcommunity search").data ?? [];
    const best = pickBest(media, hits.map((h) => ({ ...h, titles: [h.name], year: Number(h.last_air_date?.slice(0, 4)) || undefined, kind: h.type === "tv" ? "episode" as const : "movie" as const })));
    if (best) return best;
  }
  return undefined;
}

export default {
  async resolve(media) {
    const base = flow.config("base_url")!;
    const lang = flow.config("lang")!;
    const headers = { Referer: `${base}/` };
    const hit = await search(base, lang, media);
    if (!hit) throw flow.error.notFound();
    // Title page props carry the TMDB id that confirms the match.
    const page = await get(`${base}/${lang}/titles/${hit.id}-${hit.slug}${media.kind === "episode" ? `/season-${media.season}` : ""}`, { headers });
    const props = pageProps<Props>(page.text, "streamingcommunity page");
    if (props?.title?.tmdb_id !== media.tmdb) throw flow.error.notFound();
    let iframe = `${base}/${lang}/iframe/${hit.id}?language=${lang}`;
    if (media.kind === "episode") {
      const ep = props?.loadedSeason?.episodes?.find((e) => Number(e.number) === media.episode);
      if (!ep) throw flow.error.notFound();
      iframe = `${base}/${lang}/iframe/${hit.id}?episode_id=${ep.id}&next_episode=1&language=${lang}`;
    }
    const src = flow.html.select((await get(iframe, { headers })).text, "iframe", { attr: "src" })[0];
    if (!src?.startsWith("https://")) throw flow.error.parse("streamingcommunity iframe");
    const s: Source = { url: src, label: "StreamingCommunity", headers: { Referer: iframe } };
    if (hit.sub_ita) s.subLangs = ["it"];
    else s.audioLangs = [lang];
    return [s];
  },
} satisfies Provider;
