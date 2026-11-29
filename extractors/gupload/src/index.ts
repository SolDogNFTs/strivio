// Ported from Streamflix GuploadExtractor.kt (Apache-2.0); see NOTICE.
import type { Extractor } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { unslash } from "../../../lib/page.ts";
import { toStream } from "../../../lib/streams.ts";
import { xorBase64 } from "../../../lib/xor.ts";

// `_cfg = _dp("<tag>~<base64>")` is XORed with the joined `_p = [...]` strings.
function hiddenConfig(html: string): string {
  const key = (/_p\s*=\s*\[([^\]]+)\]/.exec(html)?.[1].match(/["'][^"']+["']/g) ?? []).map((s) => s.slice(1, -1)).join("");
  const data = /_cfg\s*=\s*_(?:dp|xd)\(["'][^"'~]*~([^"']+)["']\)/.exec(html)?.[1];
  if (!key || !data) return "";
  return xorBase64(unslash(data), key);
}

export default {
  async extract(src) {
    const page = await get(src.url);
    // Older pages carry a plain `config = {...}` object instead.
    const raw = /"videoUrl"\s*:\s*"([^"]+)"/.exec(`${page.text}\n${hiddenConfig(page.text)}`)?.[1];
    const url = raw && unslash(raw);
    if (!url?.startsWith("http")) throw flow.error.notFound();
    return [toStream(url, { label: src.label, headers: { Referer: `${new URL(page.url).origin}/` } })];
  },
} satisfies Extractor;
