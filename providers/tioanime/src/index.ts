// Ported from Streamflix TioAnimeProvider.kt (Apache-2.0); see NOTICE.
import type { Media, Provider, Source } from "@flow-ext/types";
import { animeQueries, type Cour, pickCour } from "../../../lib/anime.ts";
import { toItem, toSections } from "../../../lib/catalog.ts";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { pickBest } from "../../../lib/title.ts";

type Entry = Cour & { slug: string; episodes: number };

// Inline `var <name> = [...];` arrays: episode numbers on the show page, [server, url, …] rows on the episode page.
const inlineArray = <T>(html: string, name: string): T[] => {
  const json = new RegExp(`var ${name} = (\\[.*?\\]);`, "s").exec(html)?.[1];
  const v = json ? parseJson<unknown>(json, `tioanime ${name}`) : [];
  return Array.isArray(v) ? v : [];
};

// Search cards have only the title; format, year and episodes come from each show page.
async function entries(base: string, media: Media, q: string): Promise<Entry[]> {
  const yearless = { ...media, year: undefined };
  const cards = flow.html
    .selectAll((await get(`${base}/directorio?q=${encodeURIComponent(q)}`)).text, "article.anime a[href^='/anime/']")
    .map((a) => ({ slug: a.attrs.href.slice("/anime/".length), titles: [flow.html.select(a.html, "h3.title")[0]?.trim() ?? ""] }))
    .filter((c) => /^[\w-]+$/.test(c.slug) && pickBest(yearless, [c]));
  return Promise.all(
    cards.map(async (c) => {
      const html = (await get(`${base}/anime/${c.slug}`)).text;
      const meta = (css: string) => flow.html.select(html, `h1.title + .meta ${css}`)[0]?.trim() ?? "";
      const type = meta(".anime-type-peli");
      const episodes = inlineArray<unknown>(html, "episodes").filter((n) => typeof n === "number" && n > 0).length;
      return { ...c, type, kind: type === "Película" ? ("movie" as const) : ("episode" as const), year: Number(meta(".year")) || undefined, episodes: episodes || Infinity };
    }),
  );
}

async function find(base: string, media: Media) {
  for (const q of animeQueries(media)) {
    const found = await pickCour(media, await entries(base, media, q), (e) => e.episodes);
    if (found) return found;
  }
  return undefined;
}

// Home blocks after the latest episodes, by heading: [id, heading, kind].
const BLOCKS: Array<[string, string, "movie" | "show"]> = [["movies", "Últimas Peliculas", "movie"], ["ovas", "Últimos Ovas", "show"], ["specials", "Últimos Especiales", "show"]];
const SUBBED = { audioLangs: ["ja"], subLangs: ["es"] };

export default {
  async sections() {
    const base = flow.config("base_url")!;
    const home = (await get(`${base}/`)).text;
    const block = (heading: string) => home.split(`${heading}</h1>`)[1]?.split("</h1>")[0] ?? "";
    // Latest-episode cards are titled "<show> <episode>".
    const latest = flow.html.select(block("Últimos Episodios"), "article.episode h3.title").flatMap((t) => {
      const m = /^(.+?)\s+(\d+)$/.exec(t.trim());
      return m ? [toItem(m[1], "show", { episode: Number(m[2]), ...SUBBED })] : [];
    });
    const rows = BLOCKS.map(([id, heading, kind]) => ({
      id,
      title: heading,
      items: flow.html.selectAll(block(heading), "article.anime").map((a) => {
        const img = flow.html.selectAll(a.html, "img")[0]?.attrs ?? {};
        return toItem(img.alt ?? "", kind, { poster: img.src && new URL(img.src, base).href, ...SUBBED });
      }).filter((i) => i.title),
    }));
    return toSections([{ id: "latest", title: "Últimos Episodios", items: latest }, ...rows]);
  },

  async resolve(media) {
    const base = flow.config("base_url")!;
    const found = await find(base, media);
    if (!found) throw flow.error.notFound();
    const page = (await get(`${base}/ver/${found.entry.slug}-${found.episode}`)).text;
    const out = inlineArray<unknown[]>(page, "videos").flatMap((v): Source[] => {
      const [label, url] = Array.isArray(v) ? v : [];
      return typeof url === "string" && url.startsWith("https://") ? [{ url, label: String(label), ...SUBBED }] : [];
    });
    if (!out.length) throw flow.error.notFound();
    return out;
  },
} satisfies Provider;
