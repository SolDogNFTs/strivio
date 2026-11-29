// Ported from Streamflix AnikotoProvider.kt (Apache-2.0); see NOTICE.
import type { Media, Provider, Source } from "@flow-ext/types";
import { animeQueries, type Cour, pickCour } from "../../../lib/anime.ts";
import { get, XHR } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { fulfilled } from "../../../lib/media.ts";

type Entry = Cour & { id: string; episodes: number };

const LANGS: Record<string, Pick<Source, "audioLangs" | "subLangs">> = { sub: { audioLangs: ["ja"], subLangs: ["en"] }, dub: { audioLangs: ["en"] } };

// Search cards: English name, romaji in data-jp, format badge and the subbed episode count.
function cards(html: string): Entry[] {
  return flow.html.selectAll(html, "div.item").flatMap((item) => {
    const s = (css: string, attr?: string) => flow.html.select(item.html, css, attr ? { attr } : {})[0]?.trim() ?? "";
    const id = s(".poster[data-tip]", "data-tip");
    if (!/^\d+$/.test(id)) return [];
    const type = s(".meta .right");
    const titles = [s("a.name"), s("a.name", "data-jp")].filter(Boolean);
    return [{ id, titles, type, kind: type === "Movie" ? ("movie" as const) : ("episode" as const), episodes: parseInt(s(".ep-status.sub")) || Infinity }];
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

export default {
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
