// Ported from Streamflix AnimeSaturnProvider.kt (Apache-2.0); see NOTICE.
import type { Provider, Stream } from "@flow-ext/types";
import { type Cour, findDubs, itaDub } from "../../../lib/anime.ts";
import { get, XHR } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { fulfilled } from "../../../lib/media.ts";
import { toStream } from "../../../lib/streams.ts";
import { xorBase64 } from "../../../lib/xor.ts";

type Entry = Cour & { href: string; dub: boolean; episodes: number };

// Search cards: title, type badge and "07 Aprile 2013 · 25 ep" ("?? ep" while airing).
function cards(html: string): Entry[] {
  return flow.html.selectAll(html, "a.ac[href^='/anime/']").map((a) => {
    const text = (css: string) => flow.html.select(a.html, css)[0]?.trim() ?? "";
    const { title, dub } = itaDub(text(".ac__title"));
    const [date, eps = ""] = text(".ac__sub").split("·");
    const type = text(".ac__type-badge");
    const year = Number(/\b\d{4}\b/.exec(date)?.[0]) || undefined;
    return { href: a.attrs.href, titles: [title], dub, type, kind: type === "Movie" ? "movie" : "episode", year, episodes: parseInt(eps) || Infinity };
  });
}

// Embed links carry id, token and expiry; /playlist returns the file URL as base64 XORed with the token.
async function play(link: string, dub: boolean): Promise<Stream> {
  const player = flow.config("player_url")!;
  const url = URL.canParse(link) ? new URL(link) : undefined;
  const id = url?.origin === player ? /^\/embed\/(\d+)$/.exec(url.pathname)?.[1] : undefined;
  const token = url?.searchParams.get("token");
  if (!url || !id || !token) throw flow.error.parse("animesaturn embed");
  const res = await get(`${player}/embed/${id}/playlist?token=${encodeURIComponent(token)}&expires=${encodeURIComponent(url.searchParams.get("expires") ?? "")}`, {
    headers: { Referer: link, ...XHR },
  });
  const file = xorBase64(parseJson<{ d?: string }>(res.text, "animesaturn playlist").d ?? "", token);
  if (!file.startsWith("https://")) throw flow.error.notFound();
  return { ...toStream(file, { label: "AnimeSaturn" }), audioLangs: [dub ? "it" : "ja"] };
}

export default {
  async resolve(media) {
    const base = flow.config("base_url")!;
    const found = await findDubs(media, async (q) => cards((await get(`${base}/filter?key=${encodeURIComponent(q)}`)).text), [false, true], (e) => e.episodes);
    if (!found.length) throw flow.error.notFound();
    const pages = await fulfilled(found.map(async ({ entry, episode }) => ({ entry, page: await get(`${base}${entry.href}/ep-${episode}`) })));
    return fulfilled(
      pages.flatMap(({ entry, page }) => {
        // Server list: x-data="watchPage({...})".
        const data = flow.html.select(page.text, "[x-data^='watchPage(']", { attr: "x-data" })[0] ?? "";
        const servers = parseJson<{ servers?: Array<{ link?: unknown }> }>(data.slice(data.indexOf("(") + 1, data.lastIndexOf(")")), "animesaturn watch page").servers ?? [];
        return servers.flatMap((s) => (typeof s.link === "string" && s.link.includes("/embed/") ? [play(s.link, entry.dub)] : []));
      }),
    );
  },
} satisfies Provider;
