// Ported from Streamflix VoeExtractor.kt and DecryptHelper.kt (Apache-2.0); see NOTICE.
import type { Extractor } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { isHttpUrl, rot } from "../../../lib/page.ts";
import { toStream } from "../../../lib/streams.ts";
import { toSubtitle } from "../../../lib/subs.ts";

type Payload = { source?: string; captions?: Array<{ file?: string; label?: string; default?: boolean }> };

// rot13 → strip marker pairs → base64 → each char −3 → reverse → base64 → JSON.
function decode(blob: string): Payload {
  const step = flow.base64.decode(rot(blob, 13).replace(/@\$|\^\^|~@|%\?|\*~|!!|#&|_/g, ""));
  const shifted = step.replace(/[\s\S]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 3));
  return parseJson(flow.base64.decode([...shifted].reverse().join("")), "voe payload");
}

export default {
  async extract(src) {
    const first = await get(src.url, { headers: { Referer: src.url } });
    // voe.sx answers with a JS redirect to its current mirror domain.
    const mirror = /window\.location\.href\s*=\s*'(https:\/\/[^']+)'/.exec(first.text)?.[1];
    // Some mirrors first bounce non-browsers through a signed "?ch=1&js=" check that ends on an ad page.
    if (/location\.replace\('[^']*[?&]ch=1&js=/.test(first.text)) throw flow.error.blocked("voe bot check");
    const page = mirror ? await get(mirror, { headers: { Referer: src.url } }) : first;
    const blob = /<script type="application\/json">\s*\["?([^<"]+)"?\]\s*<\/script>/.exec(page.text)?.[1];
    if (!blob) throw flow.error.notFound();
    const data = decode(blob);
    if (!isHttpUrl(data.source)) throw flow.error.notFound();
    const base = /var\s+base\s*=\s*['"]([^'"]+)['"]/.exec(page.text)?.[1] ?? new URL(page.url).origin;
    const subtitles = (data.captions ?? []).flatMap((c) => (c.file ? [toSubtitle(new URL(c.file, `${base}/`).href, c.label, c.default)] : []));
    return [toStream(data.source, { label: src.label, subtitles })];
  },
} satisfies Extractor;
