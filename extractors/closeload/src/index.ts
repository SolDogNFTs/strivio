// Ported from Streamflix CloseloadExtractor.kt (Apache-2.0); see NOTICE.
import type { Extractor } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { rot, unslash, withUnpacked } from "../../../lib/page.ts";
import { toStream } from "../../../lib/streams.ts";

type Op = (s: string) => string;

// The page's dc_*(value_parts) decoder: a list of atob/reverse/rot-N steps read from its source, then an XOR "unmix" with a running acc.
function decoder(text: string): { name: string; run: (value: string) => string } | undefined {
  const fn = /function\s+(dc_\w+)\(value_parts\)\s*\{([\s\S]*?return unmix;?)\s*\}/.exec(text);
  if (!fn) return;
  const body = fn[2];
  const ops: Op[] = [...body.matchAll(/(atob\()|(reverse\(\))|replace\(\/\[a-zA-Z\]\/g[\s\S]*?o\s*-\s*base\s*\+\s*(\d+)\s*\)\s*%\s*26/g)].map((m) =>
    m[1] ? (s) => flow.base64.decode(s.replace(/\s+/g, ""), { outputEncoding: "latin1" }) : m[2] ? (s) => [...s].reverse().join("") : (s) => rot(s, Number(m[3])),
  );
  const init = Number(/var\s+acc\s*=\s*(\d+)/.exec(body)?.[1] ?? 2);
  const add = Number(/acc\s*=\s*\(\s*acc\s*\+\s*(\d+)\s*\)\s*%\s*256/.exec(body)?.[1] ?? 9);
  const run = (value: string) => {
    let acc = init;
    return [...ops.reduce((s, op) => op(s), value)]
      .map((c) => {
        const b = c.charCodeAt(0);
        acc = (acc + add) % 256;
        const plain = b ^ acc;
        acc = (acc + b) % 256;
        return String.fromCharCode(plain);
      })
      .join("")
      .trim();
  };
  return { name: fn[1], run };
}

export default {
  async extract(src) {
    const page = await get(src.url, { headers: { Referer: src.headers?.Referer ?? flow.config("referer")! } });
    const text = withUnpacked(page.text);
    const dc = decoder(text);
    if (!dc) throw flow.error.notFound();
    const calls = text.matchAll(new RegExp(String.raw`${dc.name}\(\s*\[\s*((?:"[^"]+",?\s*)+)\]\s*\)`, "g"));
    const url = [...calls]
      .map(([, parts]) => dc.run(unslash([...parts.matchAll(/"([^"]+)"/g)].map((p) => p[1]).join(""))))
      .find((u) => u.startsWith("http"));
    if (!url) throw flow.error.notFound();
    return [toStream(url, { label: src.label, kind: "hls", headers: { Referer: `${new URL(src.url).origin}/` } })];
  },
} satisfies Extractor;
