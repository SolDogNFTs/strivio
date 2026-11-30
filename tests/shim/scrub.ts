import type { Case } from "./case.ts";

const SECRET_NAME = /token|auth|session|sig|signature|hash|expires|cookie|(^|[_-])key$|^(ip|t|st|gk)$/i;
const KEEP_HEADERS = new Set(["content-type", "location", "content-length", "refresh"]);
const MIN_LEN = 6;

// Secret-named fields, plus secret query params of URLs anywhere in the JSON (signed CDN links inside API answers).
function jsonSecrets(text: string, keep: Set<string>, out: Set<string>, urlSecrets: (u: string) => void): void {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return;
  }
  const walk = (x: unknown): void => {
    if (Array.isArray(x)) return x.forEach(walk);
    if (!x || typeof x !== "object") return;
    for (const [k, val] of Object.entries(x)) {
      if (typeof val === "string" && SECRET_NAME.test(k) && !keep.has(k)) out.add(val);
      else if (typeof val === "string" && /^https?:\/\//.test(val)) urlSecrets(val);
      else walk(val);
    }
  };
  walk(v);
}

// Replaces every secret value everywhere in the case with a stable REDACTED_<n>, so replay chains still line up.
// `keepValues` are values the recorder found it can't redact (they also come out of a ciphertext).
export function scrub(c: Case, keep: string[], extra: string[], keepValues: string[] = []): { case: Case; redacted: Map<string, string> } {
  const keepSet = new Set(keep);
  const secrets = new Set(extra.filter(Boolean));
  const urlSecrets = (u: string, base?: string) => {
    if (!URL.canParse(u, base)) return;
    for (const [k, v] of new URL(u, base).searchParams) if (SECRET_NAME.test(k) && !keepSet.has(k)) secrets.add(v);
  };
  JSON.stringify(c.expect, (_, v) => (typeof v === "string" && /^https?:\/\//.test(v) && urlSecrets(v), v));
  for (const r of c.requests ?? []) {
    for (const s of r.setCookies ?? []) {
      const pair = s.split(";")[0];
      // Quoted cookie values ("v") appear unquoted inside other texts.
      if (!keepSet.has(pair.split("=")[0].trim())) secrets.add(pair.slice(pair.indexOf("=") + 1).replace(/^"(.*)"$/, "$1"));
    }
    for (const u of [r.url, r.url_final, r.headers.location]) if (u) urlSecrets(u, r.url);
    if (r.body) for (const [k, v] of new URLSearchParams(r.body)) if (SECRET_NAME.test(k) && !keepSet.has(k)) secrets.add(v);
    jsonSecrets(r.text, keepSet, secrets, urlSecrets);
    if (r.body) jsonSecrets(r.body, keepSet, secrets, urlSecrets);
    r.headers = Object.fromEntries(Object.entries(r.headers).filter(([k]) => KEEP_HEADERS.has(k) || keepSet.has(k)));
  }
  for (const b of c.browser ?? []) for (const s of b.cookies) secrets.add(s.split(";")[0].split("=").slice(1).join("="));
  const seen = JSON.stringify(c.requests ?? []);
  const list = [...secrets]
    .filter((s) => s.length >= MIN_LEN && seen.includes(s) && !keepValues.includes(s))
    .sort((a, b) => b.length - a.length);
  const names = new Map(list.map((s, i) => [s, `REDACTED_${i + 1}`]));
  const replace = (s: string) => list.reduce((acc, secret) => acc.split(secret).join(names.get(secret)!), s);
  const deep = (x: unknown): unknown =>
    typeof x === "string"
      ? replace(x)
      : Array.isArray(x)
        ? x.map(deep)
        : x && typeof x === "object"
          ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, deep(v)]))
          : x;
  return { case: deep(c) as Case, redacted: names };
}
