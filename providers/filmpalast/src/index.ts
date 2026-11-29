// Ported from Streamflix FilmPalastProvider.kt (Apache-2.0); see NOTICE.
import type { Media, Provider, Source } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { pickBest, searchTitles } from "../../../lib/title.ts";

const EPISODE = /\s+S(\d+)E(\d+)\s*$/i;
const pad = (n = 0) => String(n).padStart(2, "0");

async function find(base: string, media: Media): Promise<string | undefined> {
  const tag = media.kind === "episode" ? ` S${pad(media.season)}E${pad(media.episode)}` : "";
  const queries = searchTitles(media, "de");
  for (const q of queries) {
    const page = await get(`${base}/search/title/${encodeURIComponent(q + tag)}`);
    const items = flow.html.selectAll(page.text, "article h2 a").map((a) => {
      const ep = EPISODE.exec(a.text);
      const same = ep && Number(ep[1]) === media.season && Number(ep[2]) === media.episode;
      return { titles: [a.text.replace(EPISODE, "")], kind: (ep ? "episode" : "movie") as Media["kind"], href: a.attrs.href, ok: !ep || same };
    });
    const hit = pickBest(media, items.filter((i) => i.ok));
    if (hit?.href) return new URL(hit.href, base).href;
  }
}

export default {
  async resolve(media) {
    const base = flow.config("base_url")!;
    const url = await find(base, media);
    if (!url) throw flow.error.notFound();
    const page = await get(url);
    return flow.html.selectAll(page.text, "ul.currentStreamLinks").flatMap((block): Source[] => {
      const link = flow.html.select(block.html, "a[href^=http], a[data-player-url]", { html: true })[0] ?? "";
      const a = flow.html.selectAll(link, "a")[0]?.attrs ?? {};
      const href = a.href ?? a["data-player-url"];
      if (!href || !URL.canParse(href, base)) return [];
      const u = new URL(href, base);
      // VOE share links (voe.sx/<code>) need the /e/ player path.
      if (u.hostname === "voe.sx" && !u.pathname.startsWith("/e/")) u.pathname = `/e${u.pathname}`;
      const label = flow.html.select(block.html, "p.hostName")[0]?.trim() || u.hostname;
      return [{ url: u.href, label, headers: { Referer: `${base}/` }, audioLangs: ["de"] }];
    });
  },
} satisfies Provider;
