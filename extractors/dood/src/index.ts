// Ported from Streamflix DoodLaExtractor.kt and VidPlyExtractor.kt (Apache-2.0); see NOTICE.
import type { Extractor, FlowError } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { randomString } from "../../../lib/random.ts";
import { toStream } from "../../../lib/streams.ts";

// Dood mirrors sit behind a Cloudflare JS challenge for plain fetch; the hidden browser (G16) passes it once and its
// clearance cookie then rides in the per-call jar for the pass_md5 call.
async function player(url: string, referer: string): Promise<{ url: string; text: string; setCookies: string[] }> {
  try {
    return await get(url, { headers: { Referer: referer } });
  } catch (e) {
    if ((e as Partial<FlowError>).kind !== "blocked") throw e;
    const page = await flow.browser.load(url, { waitForSelector: "video, iframe" });
    return { url: page.url, text: page.html, setCookies: [] };
  }
}

export default {
  async extract(src) {
    const page = await player(src.url.replace("/d/", "/e/"), src.headers?.Referer ?? src.url);
    const md5Path = /\/pass_md5\/[^'"\s<]+/.exec(page.text)?.[0];
    if (!md5Path) throw flow.error.notFound();
    const origin = new URL(page.url).origin;
    const pass = await get(origin + md5Path, { headers: { Referer: page.url, Range: "bytes=0-" } });
    const prefix = pass.text.trim();
    if (!/^https?:\/\//.test(prefix)) throw flow.error.notFound();
    const token = /[?&]token=([\w-]+)/.exec(page.text)?.[1] ?? md5Path.split("/").pop();
    // The site's makePlay() only appends the random tail and token to prefixes ending in "~".
    const url = prefix.endsWith("~") ? `${prefix}${randomString(10)}?token=${token}&expiry=${Date.now()}` : prefix;
    const headers: Record<string, string> = { Referer: page.url, Origin: origin };
    const cookie = [...page.setCookies, ...pass.setCookies].map((c) => c.split(";")[0]).join("; ");
    if (cookie) headers.Cookie = cookie;
    return [toStream(url, { label: src.label, kind: "mp4", headers })];
  },
} satisfies Extractor;
