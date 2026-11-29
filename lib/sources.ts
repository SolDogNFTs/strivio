// A link's host for labels: "www.voe.sx" → "voe.sx".
export const hostLabel = (url: string): string => new URL(url).hostname.replace(/^www\./, "");

export const capitalize = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

// The first item for each key, in order.
export function uniqueBy<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => !seen.has(key(item)) && !!seen.add(key(item)));
}

// An untrusted value, when it is a parseable http(s) URL.
export const webUrl = (u: unknown): string | undefined => (typeof u === "string" && /^https?:\/\//.test(u) && URL.canParse(u) ? u : undefined);

// A base64-encoded link attribute, when it decodes to a web URL.
export const base64Link = (v = ""): string | undefined => webUrl(flow.base64.decode(v).trim());
