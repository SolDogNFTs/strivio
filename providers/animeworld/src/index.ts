// Ported from Streamflix AnimeWorldProvider.kt (Apache-2.0); see NOTICE.
import type { Media, Provider, Source, Stream } from "@flow-ext/types";
import { type Cour, findDubs, itaDub, memo } from "../../../lib/anime.ts";
import { toItem, toSections } from "../../../lib/catalog.ts";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { fulfilled } from "../../../lib/media.ts";
import { toStream } from "../../../lib/streams.ts";

type Entry = Cour & { href: string; dub: boolean; poster: string; episode?: number };

// The episode list of the site's own server; search results carry no episode counts, so the play page is the count.
const EPISODES = 'div.server[data-id="9"] li.episode a';

function items(html: string): Entry[] {
  return flow.html.selectAll(html, "div.film-list .item").flatMap((item) => {
    const a = flow.html.selectAll(item.html, "a.name")[0];
    if (!a?.attrs.href?.startsWith("/play/")) return [];
    const { title, dub } = itaDub(a.text.trim());
    const status = flow.html.select(item.html, ".status > div", { attr: "class" });
    const type = ["movie", "ova", "ona", "special"].find((c) => status.includes(c)) ?? "tv";
    const titles = [title, itaDub(a.attrs["data-jtitle"] ?? "").title].filter(Boolean);
    const poster = flow.html.select(item.html, "img", { attr: "src" })[0] ?? "";
    const episode = parseInt(flow.html.select(item.html, ".status .ep")[0]?.replace(/\D+/g, "") ?? "") || undefined;
    return [{ href: a.attrs.href, titles, dub, type, kind: type === "movie" ? ("movie" as const) : ("episode" as const), poster, episode }];
  });
}

// Home "Ultimi Episodi" tabs: [id, title, tab]. Every non-dub entry is subbed in Italian.
const TABS: Array<[string, string, string]> = [
  ["latest-dub", "Ultimi episodi (Dub ITA)", "dub"],
  ["latest-sub", "Ultimi episodi (Sub ITA)", "sub"],
  ["trending", "Tendenze", "trending"],
];
const LANGS: Pick<Source, "audioLangs" | "subLangs">[] = [{ audioLangs: ["ja"], subLangs: ["it"] }, { audioLangs: ["it"] }];

export default {
  async sections() {
    const home = (await get(`${flow.config("base_url")}/`)).text;
    return toSections(
      TABS.map(([id, title, tab]) => {
        const html = flow.html.select(home, `.widget.hotnew .content[data-name="${tab}"]`, { html: true })[0] ?? "";
        const row = items(html).map((e) => {
          const [name = "", ...altTitles] = e.titles;
          return toItem(name, e.kind === "movie" ? "movie" : "show", { altTitles, poster: e.poster, ...(tab !== "trending" && { episode: e.episode }), ...LANGS[Number(e.dub)] });
        });
        return { id, title, items: row };
      }),
    );
  },

  async resolve(media: Media) {
    const base = flow.config("base_url")!;
    const page = memo(async (href) => (await get(`${base}${href}`)).text);
    const found = await findDubs(
      media,
      async (q) => items((await get(`${base}/search?keyword=${encodeURIComponent(q)}`)).text),
      [false, true],
      async (e) => flow.html.select(await page(e.href), EPISODES).length,
    );
    if (!found.length) throw flow.error.notFound();
    return fulfilled(
      found.map(async ({ entry, episode }): Promise<Stream> => {
        const id = flow.html.select(await page(entry.href), `${EPISODES}[data-num="${episode}"]`, { attr: "data-id" })[0];
        if (!id) throw flow.error.notFound();
        const info = await get(`${base}/api/episode/info?id=${encodeURIComponent(id)}&alt=0`);
        const file = parseJson<{ grabber?: unknown }>(info.text, "animeworld episode").grabber;
        if (typeof file !== "string" || !file.startsWith("https://")) throw flow.error.notFound();
        return toStream(file, { label: "AnimeWorld", audioLangs: [entry.dub ? "it" : "ja"] });
      }),
    );
  },
} satisfies Provider;
