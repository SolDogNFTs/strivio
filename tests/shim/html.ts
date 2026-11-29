import type { HtmlNode, SelectOpts } from "@flow-ext/types";
import { JSDOM } from "jsdom";

// Default jsdom options: scripts never run and nothing is loaded.
const query = (html: string, css: string) => [...new JSDOM(html).window.document.querySelectorAll(css)];

export function select(html: string, css: string, o: SelectOpts = {}): string[] {
  const els = query(html, css);
  if (o.attr) return els.flatMap((e) => e.getAttribute(o.attr!) ?? []);
  return els.map((e) => (o.html ? e.outerHTML : (e.textContent ?? "")));
}

export function selectAll(html: string, css: string): HtmlNode[] {
  return query(html, css).map((e) => ({
    text: e.textContent ?? "",
    html: e.outerHTML,
    attrs: Object.fromEntries([...e.attributes].map((a) => [a.name, a.value])),
  }));
}
