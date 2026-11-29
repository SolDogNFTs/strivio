// Ported from Streamflix CB01Provider.kt (Apache-2.0); see NOTICE.
import type { Media, Provider, Source } from "@flow-ext/types";
import { get, XHR } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { fulfilled } from "../../../lib/media.ts";
import { pickBest, searchTitles } from "../../../lib/title.ts";

const STAY = "https://stayonline.pro";
// uprot.net links sit behind a human captcha, so only Mixdrop/Maxstream links outside it are used.
const WANTED = /mixdrop|maxstream/i;

async function find(base: string, media: Media): Promise<string | undefined> {
  const path = media.kind === "episode" ? "/serietv/" : "/";
  for (const q of searchTitles(media, "it")) {
    const page = await get(`${base}${path}?s=${encodeURIComponent(q)}`);
    const items = flow.html.selectAll(page.text, "h3.card-title a").map((a) => {
      const year = Number(/\((\d{4})\)\s*$/.exec(a.text.trim())?.[1]) || undefined;
      return { titles: [a.text.replace(/\[[^\]]*\]|\(\d{4}\)/g, "").trim()], year, href: a.attrs.href, sub: /sub-ita/i.test(a.text) };
    });
    // Prefer the dubbed post; "[Sub-ITA]" posts are separate entries.
    const hit = pickBest(media, items.filter((i) => !i.sub)) ?? pickBest(media, items);
    if (hit) return hit.href;
  }
}

function links(html: string, media: Media): Array<{ href: string; name: string }> {
  const pick = (scope: string) =>
    flow.html.selectAll(scope, "a[href]").filter((a) => WANTED.test(a.text) && !/uprot\.net/.test(a.attrs.href)).map((a) => ({ href: a.attrs.href, name: a.text.trim() }));
  if (media.kind === "movie") return flow.html.selectAll(html, "table.tableinside").flatMap((t) => pick(t.html));
  const tag = `${media.season}×${String(media.episode).padStart(2, "0")}`;
  return flow.html.selectAll(html, ".sp-body p").filter((p) => p.text.trim().startsWith(tag)).flatMap((p) => pick(p.html));
}

async function unwrap(href: string): Promise<unknown> {
  const id = /stayonline\.pro\/l\/([A-Za-z0-9]+)/.exec(href)?.[1];
  if (!id) return href;
  const res = await get(`${STAY}/ajax/linkEmbedView.php`, { method: "POST", body: { id, ref: "" }, headers: { Referer: `${STAY}/`, ...XHR } });
  const data = parseJson<{ status?: string; data?: { value?: unknown } }>(res.text, "stayonline");
  return data.status === "success" ? data.data?.value : undefined;
}

export default {
  async resolve(media) {
    const base = flow.config("base_url")!;
    const url = await find(base, media);
    if (!url) throw flow.error.notFound();
    const found = links((await get(url)).text, media);
    const targets = await fulfilled(found.map(async (l) => ({ l, target: await unwrap(l.href) })));
    return targets.flatMap(({ l, target }): Source[] =>
      typeof target === "string" && target.startsWith("http") && !/uprot\.net/.test(target) ? [{ url: target, label: l.name, headers: { Referer: `${base}/` }, audioLangs: ["it"] }] : [],
    );
  },
} satisfies Provider;
