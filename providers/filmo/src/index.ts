// Ported from Streamflix FilmoProvider.kt (Apache-2.0); see NOTICE.
import type { Media, Provider, Source } from "@flow-ext/types";
import { get, XHR } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { fulfilled } from "../../../lib/media.ts";
import { pickBest, searchTitles } from "../../../lib/title.ts";

const LANGS: Record<string, string> = { deutsch: "de", english: "en" };

async function find(base: string, media: Media): Promise<string | undefined> {
  const queries = searchTitles(media, "de");
  for (const q of queries) {
    const res = await get(`${base}/search/suggest?q=${encodeURIComponent(q)}`, { headers: { Accept: "application/json" } });
    const movies = parseJson<{ movies?: Array<{ title?: string; url?: string }> }>(res.text, "suggest").movies ?? [];
    const hit = pickBest(media, movies.flatMap((m) => (m.title && m.url ? [{ titles: [m.title], url: m.url }] : [])));
    if (hit) return new URL(hit.url, base).href;
  }
}

const decodeCookie = (v: string) => {
  try {
    return decodeURIComponent(v);
  } catch {
    return undefined;
  }
};

// The chip payload is minted into a one-time /n/<token> link that redirects to the hoster.
async function open(base: string, referer: string, p: string, csrf: string, xsrf: string): Promise<string> {
  const headers = { "Content-Type": "application/json", Accept: "application/json", ...XHR, "X-CSRF-TOKEN": csrf, "X-XSRF-TOKEN": xsrf, Origin: base, Referer: referer };
  const { x } = parseJson<{ x?: string }>((await get(`${base}/n`, { method: "POST", headers, body: JSON.stringify({ p }) })).text, "mint");
  if (!x) throw flow.error.parse("mint token");
  const res = await get(`${base}/n/${encodeURIComponent(x)}`, { redirect: "manual" });
  const to = res.headers.location ?? flow.html.select(res.text, "a.open", { attr: "href" })[0];
  if (!to) throw flow.error.parse("hoster redirect");
  return new URL(to, base).href;
}

export default {
  async resolve(media) {
    if (media.kind !== "movie") throw flow.error.notFound();
    const base = flow.config("base_url")!;
    const url = await find(base, media);
    if (!url) throw flow.error.notFound();
    const page = await get(url);
    const csrf = flow.html.select(page.text, "meta[name=csrf-token]", { attr: "content" })[0];
    const cookie = page.setCookies.map((c) => /^XSRF-TOKEN=([^;]+)/.exec(c)?.[1]).find(Boolean);
    const xsrf = cookie && decodeCookie(cookie);
    if (!csrf || !xsrf) throw flow.error.parse("csrf session");
    const chips = flow.html.selectAll(page.text, ".provider-row").flatMap((row) => {
      const lang = flow.html.select(row.html, ".provider-row__lang")[0]?.trim() ?? "";
      return flow.html.selectAll(row.html, "[data-provider-chip][data-p]").map((chip) => {
        const name = chip.attrs["aria-label"] || flow.html.select(chip.html, ".provider-chip__name")[0]?.trim() || "Server";
        const tags = flow.html.select(chip.html, ".provider-chip__metadata-tag").map((t) => t.trim()).join(" ");
        return { p: chip.attrs["data-p"], label: [name, lang, tags].filter(Boolean).join(" | "), audio: LANGS[lang.toLowerCase()] };
      });
    });
    return fulfilled(
      chips.map(async (c): Promise<Source> => ({
        url: await open(base, url, c.p, csrf, xsrf),
        label: c.label,
        headers: { Referer: `${base}/` },
        ...(c.audio && { audioLangs: [c.audio] }),
      })),
    );
  },
} satisfies Provider;
