// Ported from Streamflix LatanimeProvider.kt (Apache-2.0); see NOTICE.
import type { Media, Provider, Source } from "@flow-ext/types";
import { type Cour, findDubs, memo } from "../../../lib/anime.ts";
import { audioHints } from "../../../lib/audio.ts";
import { toItem, toSections } from "../../../lib/catalog.ts";
import { get } from "../../../lib/http.ts";
import { fulfilled } from "../../../lib/media.ts";
import { base64Link } from "../../../lib/sources.ts";

type Entry = Cour & { href: string; dub: string };

// Dubs are their own entries, "<title> Latino" / "<title> Castellano"; the rest are subbed.
const DUB = /\s+(latino|castellano)$/i;
// Some first seasons are "<title> S1" next to "<title> S2"; the bare title matches TMDB's.
const S1 = /\s+S1$/i;

// Search cards: title, a label ("Anime", "Latino", "Pelicula Latino", "Ova Latino"…) and the year.
function cards(html: string): Entry[] {
  return flow.html.selectAll(html, "a[href*='/anime/']").flatMap((a) => {
    const name = flow.html.select(a.html, ".seriedetails h3")[0]?.trim();
    if (!name) return [];
    const [label = "", year = ""] = flow.html.select(a.html, ".seriedetails span");
    const type = /pel[ií]cula/i.test(label) ? "movie" : /\bova\b/i.test(label) ? "ova" : "tv";
    const dub = DUB.exec(name)?.[1].toLowerCase() ?? "";
    return [{ href: a.attrs.href, titles: [name.replace(DUB, "").replace(S1, "")], dub, type, kind: type === "movie" ? ("movie" as const) : ("episode" as const), year: Number(year.trim()) || undefined }];
  });
}

const langsOf = (dub: string) => (dub ? audioHints(dub) : { audioLangs: ["ja"], subLangs: ["es"] });

export default {
  async sections() {
    const home = (await get(`${flow.config("base_url")}/`)).text.split("Series recientes")[0];
    // Latest-episode cards read "Episodio <n> - <title>[ Latino| Castellano]".
    const items = flow.html.select(home, "article h3").flatMap((h) => {
      const m = /^Episodio\s+(\d+)\s+-\s+(.+)$/.exec(h.trim());
      if (!m) return [];
      const dub = DUB.exec(m[2])?.[1].toLowerCase() ?? "";
      return [{ dub, item: toItem(m[2].replace(DUB, "").replace(S1, ""), "show", { episode: Number(m[1]), ...langsOf(dub) }) }];
    });
    return toSections([
      { id: "latest-dub", title: "Últimos episodios (doblados)", items: items.filter((i) => i.dub).map((i) => i.item) },
      { id: "latest-sub", title: "Últimos episodios (subtitulados)", items: items.filter((i) => !i.dub).map((i) => i.item) },
    ]);
  },

  async resolve(media: Media) {
    const base = flow.config("base_url")!;
    const page = memo(async (href) => (await get(new URL(href, base).href)).text);
    const found = await findDubs(
      media,
      async (q) => cards((await get(`${base}/buscar?q=${encodeURIComponent(q)}`)).text),
      ["", "latino", "castellano"],
      async (e) => new Set(flow.html.select(await page(e.href), "a[href*='/ver/']", { attr: "href" })).size,
    );
    if (!found.length) throw flow.error.notFound();
    const out = await fulfilled(
      found.map(async ({ entry, episode }) => {
        const link = flow.html.select(await page(entry.href), `a[href$='-episodio-${episode}']`, { attr: "href" })[0];
        if (!link) throw flow.error.notFound();
        const langs = langsOf(entry.dub);
        return flow.html.selectAll((await get(new URL(link, base).href)).text, "li#play-video > a.play-video[data-player]").flatMap((a): Source[] => {
          const url = base64Link(a.attrs["data-player"])?.replace(/^http:\/\//, "https://");
          return url ? [{ url, label: a.text.trim() || "Latanime", ...langs }] : [];
        });
      }),
    );
    if (!out.flat().length) throw flow.error.notFound();
    return out.flat();
  },
} satisfies Provider;
