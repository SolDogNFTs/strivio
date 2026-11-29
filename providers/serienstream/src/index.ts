// Ported from Streamflix SerienStreamProvider.kt (Apache-2.0); see NOTICE.
import type { Media, Provider, Source } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { pickBest, searchTitles } from "../../../lib/title.ts";

type Altcha = { algorithm?: string; challenge?: string; salt?: string; signature?: string; maxnumber?: number };

async function find(base: string, media: Media): Promise<string | undefined> {
  const queries = searchTitles(media, "de");
  for (const q of queries) {
    const page = await get(`${base}/suche?term=${encodeURIComponent(q)}&tab=shows`);
    const items = flow.html.selectAll(page.text, "div.search-results-list div.card.cover-card").flatMap((card) => {
      const href = flow.html.select(card.html, "a[href^='/serie/']", { attr: "href" })[0];
      const title = flow.html.select(card.html, "h6.show-title")[0]?.trim();
      return href && title ? [{ titles: [title], href }] : [];
    });
    const hit = pickBest(media, items);
    if (hit) return new URL(`${hit.href}/staffel-${media.season}/episode-${media.episode}`, base).href;
  }
}

// The /r redirect gate offers Altcha (SHA-256 proof of work) next to Turnstile; solving it yields the hoster redirect.
async function solveGate(base: string, episode: string, challengeUrl: string, fields: { _token: string; t: string }): Promise<string | undefined> {
  const c = parseJson<Altcha>((await get(challengeUrl, { headers: { Accept: "application/json", Referer: episode } })).text, "altcha challenge");
  if (!c.challenge || !c.salt) throw flow.error.parse("altcha challenge");
  const number = flow.crypto.pow({ algo: "sha256", prefix: c.salt, target: { equalsHex: c.challenge }, max: c.maxnumber ?? 100000 });
  if (number === null) return;
  const altcha = flow.base64.encode(JSON.stringify({ algorithm: c.algorithm, challenge: c.challenge, number, salt: c.salt, signature: c.signature }));
  const res = await get(`${base}/r`, { method: "POST", body: { ...fields, altcha }, headers: { Referer: episode }, redirect: "manual" });
  const to = res.headers.location;
  return to && new URL(to, base).host !== new URL(base).host ? to : undefined;
}

export default {
  async resolve(media) {
    if (media.kind !== "episode") throw flow.error.notFound();
    const base = flow.config("base_url")!;
    const url = await find(base, media);
    if (!url) throw flow.error.notFound();
    const page = await get(url);
    const links = flow.html.selectAll(page.text, "button.link-box[data-play-url]");
    if (!links.length) throw flow.error.notFound();
    const challengeUrl = flow.html.select(page.text, "#episode-redirect-gate-root", { attr: "data-altcha-challenge-url" })[0];
    const token = flow.html.select(page.text, "meta[name=csrf-token]", { attr: "content" })[0];
    // Without the Altcha option only Turnstile is left, which needs a human.
    if (!challengeUrl || !token) throw flow.error.blocked("turnstile gate");
    const out: Source[] = [];
    // One at a time: every link needs its own fresh challenge.
    for (const b of links) {
      const t = new URL(b.attrs["data-play-url"], base).searchParams.get("t");
      const to = t && (await solveGate(base, url, new URL(challengeUrl, base).href, { _token: token, t }));
      if (!to) continue;
      const lang = b.attrs["data-language-label"] ?? "";
      const audio = /^deutsch/i.test(lang) ? "de" : /^englisch/i.test(lang) ? "en" : undefined;
      out.push({ url: to, label: [b.attrs["data-provider-name"] || new URL(to).hostname, lang].filter(Boolean).join(" | "), ...(audio && { audioLangs: [audio] }) });
    }
    return out;
  },
} satisfies Provider;
