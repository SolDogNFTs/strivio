// Ported from Streamflix AnimeUnityProvider.kt (Apache-2.0); see NOTICE.
import type { CatalogItem, Media, Provider, Source } from "@flow-ext/types";
import { animeQueries, pickCour } from "../../../lib/anime.ts";
import { toItem, toSections } from "../../../lib/catalog.ts";
import { get } from "../../../lib/http.ts";
import { pageProps } from "../../../lib/inertia.ts";
import { list, num, parseJson, str } from "../../../lib/json.ts";
import { fulfilled } from "../../../lib/media.ts";

type Hit = { id: number; slug: string; anilist_id?: number; title?: string | null; title_ja?: string | null; title_eng?: string | null; type?: string; year?: number; total_episodes?: number };
type Video = { id?: number; language?: string };

type Anime = {
  title?: unknown; title_ja?: unknown; title_it?: unknown; type?: unknown; year?: unknown;
  anilist_id?: unknown; mal_id?: unknown; images?: { poster?: unknown };
};
type Home = {
  latestEpisodes?: { data?: Array<{ language?: unknown; episode?: { number?: unknown; anime?: Anime } }> };
  topAnimes?: { week?: Anime[] };
  latestAnimes?: Anime[];
  upcomingAnimes?: Anime[];
};

// Posters come from AniList's CDN as bx<anilist id>-<hash>, which pins the item even where the JSON omits anilist_id.
function item(a: Anime | undefined, extra: Partial<CatalogItem> = {}): CatalogItem[] {
  const title = str(a?.title);
  if (!a || !title) return [];
  const poster = str(a.images?.poster);
  const anilist = num(a.anilist_id) ?? num(/\/bx(\d+)-/.exec(poster)?.[1]);
  const altTitles = [str(a.title_ja), str(a.title_it)];
  return [toItem(title, a.type === "movie" ? "movie" : "show", { altTitles, year: num(a.year), anilist, mal: num(a.mal_id), poster, ...extra })];
}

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
  async sections() {
    const home = pageProps<Home>((await get(`${flow.config("base_url")}/`)).text, "animeunity home");
    const latest = (lang: string) =>
      list(home?.latestEpisodes?.data).filter((e) => e.language === lang).flatMap((e) => item(e.episode?.anime, { episode: num(e.episode?.number), ...LANGS[lang] }));
    return toSections([
      { id: "latest-dub", title: "Ultimi episodi doppiati", items: latest("ita") },
      { id: "latest-sub", title: "Ultimi episodi (SUB ITA)", items: latest("jpn") },
      { id: "top-week", title: "Top della settimana", items: list(home?.topAnimes?.week).flatMap((a) => item(a)) },
      { id: "new", title: "Ultime aggiunte", items: list(home?.latestAnimes).flatMap((a) => item(a)) },
      { id: "upcoming", title: "In arrivo", items: list(home?.upcomingAnimes).flatMap((a) => item(a)) },
    ]);
  },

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
