// Ported from Streamflix NuuploadExtractor.kt (Apache-2.0); see NOTICE.
import type { Extractor } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { KEYED_MEDIA, originHeaders, withUnpacked } from "../../../lib/page.ts";
import { toStream } from "../../../lib/streams.ts";
import { toSubtitle } from "../../../lib/subs.ts";

// Each array item is base64 of a number padded with junk; minus the page's offset it is one URL char.
function obfuscated(text: string): string | undefined {
  const offset = /String\.fromCharCode\(parseInt\(atob\(\w+\)\.replace\(\/\\D\/g,''\)\)\s*-\s*(\d+)\)/.exec(text)?.[1];
  const parts = /var\s+\w+\s*=\s*\[((?:"[^"]*"|'[^']*')(?:\s*,\s*(?:"[^"]*"|'[^']*'))*)\]/.exec(text)?.[1];
  if (!offset || !parts) return;
  const base = [...parts.matchAll(/["']([^"']+)["']/g)]
    .map(([, p]) => String.fromCharCode(Number(flow.base64.decode(p).replace(/\D/g, "")) - Number(offset)))
    .join("");
  if (!base.startsWith("http")) return;
  const session = /var\s+sesz\s*=\s*["']([^"']+)["']/.exec(text)?.[1];
  return session ? `${base}${base.includes("?") ? "&" : "?"}s=${session}` : base;
}

export default {
  async extract(src) {
    // /iframe/?url=<embed> only wraps another host's embed.
    const nested = new URL(src.url).searchParams.get("url");
    if (nested?.startsWith("http")) return [{ url: nested, label: src.label }];
    const page = await get(src.url, { headers: { Referer: src.headers?.Referer ?? "https://nupload.top/" } });
    const text = withUnpacked(page.text);
    const hidden = obfuscated(text);
    const iframe = flow.html.select(page.text, "iframe[src]", { attr: "src" })[0];
    if (!hidden && iframe) {
      const url = new URL(iframe, page.url).href;
      if (!/(^|\.)nupload\./.test(new URL(url).hostname)) return [{ url, label: src.label }];
    }
    const file = hidden ?? KEYED_MEDIA.exec(text)?.[1];
    if (!file) throw flow.error.notFound();
    const subtitles = flow.html.selectAll(page.text, "track[src]").map((t) => toSubtitle(new URL(t.attrs.src, page.url).href, t.attrs.label || t.attrs.srclang, "default" in t.attrs));
    const kind = hidden ? "hls" : undefined;
    return [toStream(new URL(file, page.url).href, { label: src.label, kind, headers: originHeaders(page.url), subtitles })];
  },
} satisfies Extractor;
