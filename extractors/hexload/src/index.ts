// Ported from Streamflix HexloadExtractor.kt (Apache-2.0); see NOTICE.
import type { Extractor } from "@flow-ext/types";
import { get, XHR } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { toStream } from "../../../lib/streams.ts";

export default {
  async extract(src) {
    const u = new URL(src.url);
    const seg = u.pathname.split("/").filter((s) => s && !["e", "d", "embed"].includes(s));
    const code = (seg.find((s) => s.startsWith("embed-")) ?? seg[0])?.replace(/^embed-/, "").split(".")[0];
    if (!code) throw flow.error.notFound();
    const res = await get(`${u.origin}/download`, {
      method: "POST",
      headers: { Referer: src.url, ...XHR },
      body: { op: "download3", id: code, ajax: "1", method_free: "1", dataType: "json" },
    });
    const url = parseJson<{ result?: { url?: unknown } }>(res.text, "hexload download").result?.url;
    if (typeof url !== "string" || !url.startsWith("http")) throw flow.error.notFound();
    return [toStream(url.replace(/&amp;/g, "&"), { label: src.label })];
  },
} satisfies Extractor;
