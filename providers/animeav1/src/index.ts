// Ported from Streamflix AnimeAv1Provider.kt (Apache-2.0); see NOTICE.
import type { Media, Provider, Source } from "@flow-ext/types";
import { animeQueries, type Cour, pickCour } from "../../../lib/anime.ts";
import { toItem, toSections } from "../../../lib/catalog.ts";
import { get } from "../../../lib/http.ts";
import { list, num, parseJson, str } from "../../../lib/json.ts";

type Entry = Cour & { slug: string };
type Embed = { server?: unknown; url?: unknown };

const LANGS: Record<string, Pick<Source, "audioLangs" | "subLangs">> = { SUB: { audioLangs: ["ja"], subLangs: ["es"] }, DUB: { audioLangs: ["es-419"] } };

// SvelteKit __data.json: the node whose root has `key`, a flat devalue table where objects and arrays hold indexes into it.
async function pageData<T>(url: string, key: string): Promise<T> {
  const nodes = parseJson<{ nodes?: Array<{ data?: unknown[] } | null> }>((await get(url)).text, "animeav1 data").nodes ?? [];
  const data = nodes.find((n) => {
    const root = n?.data?.[0];
    return !!root && typeof root === "object" && key in root;
  })?.data;
  if (!data) throw flow.error.parse("animeav1 data");
  // A cycle or runaway nesting is a malformed table.
  const at = (i: unknown, depth = 0): unknown => {
    if (depth > 64) throw flow.error.parse("animeav1 data");
    const v = typeof i === "number" && i >= 0 ? data[i] : undefined;
    // ["Date", "…"] and friends are typed values; plain arrays are index lists.
    if (Array.isArray(v)) return typeof v[0] === "string" ? v[1] : v.map((j) => at(j, depth + 1));
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, j]) => [k, at(j, depth + 1)]));
    return v;
  };
  return at(0) as T;
}

async function find(base: string, media: Media) {
  for (const q of animeQueries(media)) {
    type Result = { title?: unknown; slug?: unknown; category?: { slug?: unknown } };
    const { results } = await pageData<{ results?: Result[] }>(`${base}/catalogo/__data.json?search=${encodeURIComponent(q)}`, "results");
    const entries = (Array.isArray(results) ? results : []).flatMap((r): Entry[] => {
      const type = String(r.category?.slug ?? "");
      return typeof r.slug === "string" && typeof r.title === "string" ? [{ slug: r.slug, titles: [r.title], type, kind: type === "pelicula" ? "movie" : "episode" }] : [];
    });
    const found = await pickCour(media, entries, async (e) => {
      const count = (await pageData<{ media?: { episodesCount?: unknown } }>(`${base}/media/${e.slug}/__data.json`, "media")).media?.episodesCount;
      return typeof count === "number" && count > 0 ? count : Infinity;
    });
    if (found) return found;
  }
  return undefined;
}

type Home = {
  latestEpisodes?: Array<{ number?: unknown; media?: { title?: unknown } }>;
  latestMedia?: Array<{ title?: unknown; category?: { name?: unknown } }>;
};

export default {
  async sections() {
    const base = flow.config("base_url")!;
    const home = await pageData<Home>(`${base}/__data.json`, "latestEpisodes");
    const episodes = list(home.latestEpisodes).map((e) => toItem(str(e.media?.title), "show", { episode: num(e.number) }));
    const added = list(home.latestMedia).map((m) => toItem(str(m.title), str(m.category?.name) === "Película" ? "movie" : "show"));
    return toSections([
      { id: "latest", title: "Episodios recientes", items: episodes.filter((i) => i.title) },
      { id: "new", title: "Animes recientes", items: added.filter((i) => i.title) },
    ]);
  },

  async resolve(media) {
    const base = flow.config("base_url")!;
    const found = await find(base, media);
    if (!found) throw flow.error.notFound();
    const { embeds } = await pageData<{ embeds?: Record<string, Embed[]> }>(`${base}/media/${found.entry.slug}/${found.episode}/__data.json`, "embeds");
    const out = Object.entries(LANGS).flatMap(([lang, langs]) =>
      (Array.isArray(embeds?.[lang]) ? embeds[lang] : []).flatMap((e): Source[] =>
        typeof e.url === "string" && e.url.startsWith("https://") ? [{ url: e.url, label: `${String(e.server ?? "AnimeAV1")} (${lang})`, headers: { Referer: `${base}/` }, ...langs }] : [],
      ),
    );
    if (!out.length) throw flow.error.notFound();
    return out;
  },
} satisfies Provider;
