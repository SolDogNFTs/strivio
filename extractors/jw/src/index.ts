// Ported from Streamflix StreamWishExtractor.kt, VidHideExtractor.kt and GenericPackedSourceExtractor.kt (Apache-2.0); see NOTICE.
import type { Extractor, FetchInit, Source, Subtitle } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { KEYED_MEDIA, originHeaders, unslash, withUnpacked } from "../../../lib/page.ts";
import { toStream } from "../../../lib/streams.ts";
import { toSubtitle } from "../../../lib/subs.ts";

const MAX_HOPS = 5;
const MEDIA = String.raw`[^"']+\.(?:m3u8|mp4)(?:\?[^"']*)?`;
const HLS_KEY = /["']?hls(\d*)["']?\s*[:=]\s*["']((?:https?:\/\/|\/)[^"']+)["']/g;
const SOURCE = [
  KEYED_MEDIA,
  new RegExp(String.raw`sources?\s*[:=]\s*\[\s*["'](https?://${MEDIA})["']`, "i"),
  new RegExp(String.raw`["'](https?://${MEDIA})["']`, "i"),
];
const REDIRECT = [
  /location(?:\.href)?\.replace\(\s*["']([^"']+)["']\s*\)/i,
  /location(?:\.href)?\s*=\s*["']([^"']+)["']/i,
  /<meta[^>]+http-equiv=["']refresh["'][^>]+content=["'][^"']*url=([^"'>]+)["']/i,
];

// Hosts whose share links aren't the player page.
function playerRequest(src: Source): [string, FetchInit?] {
  const u = new URL(src.url);
  const code = u.pathname.split("/").filter(Boolean).pop()?.replace(/\.html$/, "") ?? "";
  if (/(^|\.)streamhub\.to$/.test(u.hostname)) return [src.url.replace("/d/", "/e/")];
  // Vidmoly keeps moving its player domain; the current one is config so an override can follow it.
  if (/^vidmoly\.(me|net|org|to|biz)$/.test(u.hostname)) return [src.url.replace(u.hostname, flow.config("vidmoly_host")!)];
  if (u.pathname.includes("/embed-")) return [src.url];
  if (/^(hxfile\.co|xshotcok\.com)$/.test(u.hostname)) return [`${u.origin}/embed-${code}.html`];
  if (/^uqload\./.test(u.hostname)) {
    return [`${u.origin}/dl`, { method: "POST", body: { op: "embed", file_code: code, auto: "1", referer: src.headers?.Referer ?? "" } }];
  }
  if (/^(savefiles\.com|streamhls\.to)$/.test(u.hostname)) return [`${u.origin}/dl?op=embed&file_code=${code}&auto=0&referer=`];
  return [src.url];
}

function findSource(text: string, base: string): string | undefined {
  const hls = [...text.matchAll(HLS_KEY)].sort((a, b) => Number(b[1] || 0) - Number(a[1] || 0))[0]?.[2];
  const hit = hls ?? SOURCE.map((r) => r.exec(text)?.[1]).find(Boolean);
  return hit && new URL(hit, base).href;
}

function findSubtitles(text: string, base: string): Subtitle[] {
  const block = /tracks\s*:\s*\[([\s\S]*?)\]/.exec(text)?.[1] ?? "";
  return [...block.matchAll(/\{[^}]*\}/g)].flatMap(([obj]) => {
    const field = (k: string) => new RegExp(String.raw`["']?${k}["']?\s*:\s*["']([^"']*)["']`).exec(obj)?.[1];
    const file = field("file");
    const kind = field("kind") ?? "captions";
    const label = field("label");
    if (!file || (kind !== "captions" && kind !== "subtitles") || label === "Upload captions") return [];
    return [toSubtitle(new URL(file, base).href, label)];
  });
}

export default {
  async extract(src) {
    let [url, init] = playerRequest(src);
    let referer = src.headers?.Referer ?? `${new URL(url).origin}/`;
    for (let hop = 0; hop < MAX_HOPS; hop++) {
      const page = await get(url, { ...init, headers: { Referer: referer } });
      const text = unslash(withUnpacked(page.text)).replace(/\\u0026|&amp;/g, "&");
      const pageUrl = page.url;
      const media = findSource(text, pageUrl);
      if (media) {
        return [toStream(media, { label: src.label, headers: originHeaders(pageUrl), subtitles: findSubtitles(text, pageUrl) })];
      }
      const next = REDIRECT.map((r) => r.exec(text)?.[1]).find(Boolean);
      const target = next && URL.canParse(next, pageUrl) ? new URL(next, pageUrl) : undefined;
      // Same-host hops, or https elsewhere: permissions.hosts then refuses any host this extension doesn't cover.
      if (!target || (target.host !== new URL(pageUrl).host && target.protocol !== "https:")) break;
      referer = pageUrl;
      url = target.href;
      init = undefined;
    }
    throw flow.error.notFound();
  },
} satisfies Extractor;
