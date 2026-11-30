// Ported from Streamflix AnikotoProvider.kt (Apache-2.0); see NOTICE.
import type { Media, Provider, Section, Source } from "@flow-ext/types";
import { animeQueries, type Cour, pickCour } from "../../../lib/anime.ts";
import { toItem, toSections } from "../../../lib/catalog.ts";
import { get, XHR } from "../../../lib/http.ts";
import { parseJson, str } from "../../../lib/json.ts";
import { fulfilled } from "../../../lib/media.ts";

type Entry = Cour & { id: string; episodes: number; dubbed: number; poster: string };

const LANGS: Record<string, Pick<Source, "audioLangs" | "subLangs">> = { sub: { audioLangs: ["ja"], subLangs: ["en"] }, dub: { audioLangs: ["en"] } };

// Cards: English name, romaji in data-jp, format badge and the subbed/dubbed episode counts.
function cards(html: string): Entry[] {
  return flow.html.selectAll(html, "div.item").flatMap((item) => {
    const s = (css: string, attr?: string) => flow.html.select(item.html, css, attr ? { attr } : {})[0]?.trim() ?? "";
    const id = s(".poster[data-tip]", "data-tip");
    if (!/^\d+$/.test(id)) return [];
    const type = s(".meta .right");
    const titles = [s("a.name"), s("a.name", "data-jp")].filter(Boolean);
    const kind = type === "Movie" ? ("movie" as const) : ("episode" as const);
    return [{ id, titles, type, kind, episodes: parseInt(s(".ep-status.sub")) || Infinity, dubbed: parseInt(s(".ep-status.dub")) || 0, poster: s("img", "src") }];
  });
}

async function find(base: string, media: Media) {
  for (const q of animeQueries(media)) {
    const found = await pickCour(media, cards((await get(`${base}/filter?keyword=${encodeURIComponent(q)}`)).text), (e) => e.episodes);
    if (found) return found;
  }
  return undefined;
}

// The AJAX endpoints answer {result: <html>} or, for one server, {result: {url}}.
const ajax = async <T>(url: string, what: string) => parseJson<{ result?: T }>((await get(url, { headers: XHR })).text, what).result;

// Home widgets, each an AJAX page of cards: [id, title, widget name, language of its episode counts].
const WIDGETS: Array<[string, string, string, "sub" | "dub" | ""]> = [
  ["latest-sub", "Latest Episode (Sub)", "updated-sub", "sub"],
  ["latest-dub", "Latest Episode (Dub)", "updated-dub", "dub"],
  ["trending", "Trending", "trending", ""],
];

export default {
  async sections() {
    const base = flow.config("base_url")!;
    const rows = await Promise.all(
      WIDGETS.map(async ([id, title, widget, lang]): Promise<Section> => {
        const html = str(await ajax<unknown>(`${base}/ajax/home/widget/${widget}?page=1`, "anikoto widget"));
        const items = cards(html).map((c) => {
          const [name, ...altTitles] = c.titles;
          const episode = lang === "dub" ? c.dubbed : lang === "sub" && Number.isFinite(c.episodes) ? c.episodes : undefined;
          return toItem(name ?? "", c.kind === "movie" ? "movie" : "show", { altTitles, poster: c.poster, episode, ...(lang && LANGS[lang]) });
        });
        return { id, title, items: items.filter((i) => i.title) };
      }),
    );
    return toSections(rows);
  },

  async resolve(media) {
    const base = flow.config("base_url")!;
    const found = await find(base, media);
    if (!found) throw flow.error.notFound();
    const list = (await ajax<string>(`${base}/ajax/episode/list/${found.entry.id}`, "anikoto episodes")) ?? "";
    const token = flow.html.select(list, `a[data-num="${found.episode}"]`, { attr: "data-ids" })[0];
    if (!token) throw flow.error.notFound();
    const servers = (await ajax<string>(`${base}/ajax/server/list?servers=${encodeURIComponent(token)}`, "anikoto servers")) ?? "";
    const links = flow.html.selectAll(servers, ".servers .type").flatMap((type) =>
      flow.html.selectAll(type.html, "li[data-link-id]").map((li) => ({ type: type.attrs["data-type"] ?? "", id: li.attrs["data-link-id"], name: li.text.trim() })),
    );
    if (!links.length) throw flow.error.notFound();
    return fulfilled(
      links.map(async (l): Promise<Source> => {
        const url = (await ajax<{ url?: unknown }>(`${base}/ajax/server?get=${encodeURIComponent(l.id)}`, "anikoto server"))?.url;
        if (typeof url !== "string" || !url.startsWith("https://")) throw flow.error.parse("anikoto server");
        return { url, label: `${l.name} (${l.type.toUpperCase()})`, headers: { Referer: `${base}/` }, ...LANGS[l.type] };
      }),
    );
  },
} satisfies Provider;
