// Ported from Streamflix AnimeUnityProvider.kt (Apache-2.0); see NOTICE.
import type { Media, Provider, Source } from "@flow-ext/types";
import { animeQueries, pickCour } from "../../../lib/anime.ts";
import { get } from "../../../lib/http.ts";
import { pageProps } from "../../../lib/inertia.ts";
import { parseJson } from "../../../lib/json.ts";
import { fulfilled } from "../../../lib/media.ts";

type Hit = { id: number; slug: string; anilist_id?: number; title?: string | null; title_ja?: string | null; title_eng?: string | null; type?: string; year?: number; total_episodes?: number };
type Video = { id?: number; language?: string };

// Each episode carries one video per audio: "jpn" is subbed in Italian.
const LANGS: Record<string, Pick<Source, "audioLangs" | "subLangs">> = { ita: { audioLangs: ["it"] }, jpn: { audioLangs: ["ja"], subLangs: ["it"] } };

async function search(base: string, media: Media) {
  for (const q of animeQueries(media)) {
    const res = await get(`${base}/api/archive?query=${encodeURIComponent(q)}`);
    const hits = (parseJson<{ data?: Hit[] }>(res.text, "animeunity search").data ?? []).filter((h) => typeof h.id === "number" && typeof h.slug === "string");
    const entries = hits.map((h) => ({
      ...h,
      titles: [h.title, h.title_ja, h.title_eng].filter((t): t is string => !!t),
      kind: h.type === "movie" ? ("movie" as const) : ("episode" as const),
      type: h.type ?? "",
      anilist: h.anilist_id,
    }));
    const found = await pickCour(media, entries, (e) => e.total_episodes || Infinity);
    if (found) return found;
  }
  return undefined;
}

export default {
  async resolve(media) {
    const base = flow.config("base_url")!;
    const found = await search(base, media);
    if (!found) throw flow.error.notFound();
    const { entry, episode } = found;
    // The API returns a page of episodes starting at `start`.
    const res = await get(`${base}/api/anime/${entry.id}/episodes?start=${episode}`);
    const eps = parseJson<{ episodes?: Array<{ number?: string; videos?: Video[] }> }>(res.text, "animeunity episodes").episodes ?? [];
    const videos = eps.find((e) => Number(e.number) === episode)?.videos?.filter((v) => typeof v.id === "number") ?? [];
    if (!videos.length) throw flow.error.notFound();
    return fulfilled(
      videos.map(async (v) => {
        const page = `${base}/anime/${entry.id}-${entry.slug}/${v.id}`;
        const embed = pageProps<{ embedUrl?: unknown }>((await get(page)).text, "animeunity page")?.embedUrl;
        if (typeof embed !== "string" || !embed.startsWith("https://")) throw flow.error.parse("animeunity embed");
        return { url: embed, label: "AnimeUnity", headers: { Referer: page }, ...LANGS[v.language ?? ""] } satisfies Source;
      }),
    );
  },
} satisfies Provider;
