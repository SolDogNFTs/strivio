// Ported from Streamflix AnimeWorldProvider.kt (Apache-2.0); see NOTICE.
import type { Media, Provider, Stream } from "@flow-ext/types";
import { type Cour, findDubs, itaDub, memo } from "../../../lib/anime.ts";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { fulfilled } from "../../../lib/media.ts";
import { toStream } from "../../../lib/streams.ts";

type Entry = Cour & { href: string; dub: boolean };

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
    return [{ href: a.attrs.href, titles, dub, type, kind: type === "movie" ? ("movie" as const) : ("episode" as const) }];
  });
}

export default {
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
        return { ...toStream(file, { label: "AnimeWorld" }), audioLangs: [entry.dub ? "it" : "ja"] };
      }),
    );
  },
} satisfies Provider;
