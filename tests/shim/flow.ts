import type { BrowserOpts, BrowserResult, ErrorKind, FetchInit, FetchResponse, Flow } from "@flow-ext/types";
import { crypto } from "./crypto.ts";
import { select, selectAll } from "./html.ts";
import { variants } from "./m3u8.ts";
import { unpack } from "./unpack.ts";

export type Manifest = {
  id: string;
  name: string;
  version: string;
  api: "0.2";
  kind: "provider" | "extractor";
  languages: string[];
  permissions: { hosts: string[]; eval: boolean; browser: boolean };
  config?: Record<string, string>;
  handles?: string[];
};

export type Req = { method: string; url: string; body?: string; headers: Record<string, string> };
type Transport = (req: Req, init: FetchInit) => Promise<FetchResponse>;
type BrowserTransport = (url: string, o: BrowserOpts) => Promise<BrowserResult>;

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";

export class FlowError extends Error {
  readonly kind: ErrorKind;
  constructor(kind: ErrorKind, why = "") {
    super(why ? `${kind}: ${why}` : kind);
    this.kind = kind;
  }
}

export function hostAllowed(host: string, globs: string[]): boolean {
  return globs.some((g) => (g.startsWith("*.") ? host.endsWith(g.slice(1)) : host === g));
}

const notInShim = (name: string) => () => {
  throw new Error(`shim: ${name} is not implemented yet`);
};

export function createFlow(
  m: Manifest,
  config: Record<string, string>,
  transport: Transport,
  browser: BrowserTransport,
): Flow {
  const hosts = m.permissions.hosts;
  const jar: Array<{ domain: string; name: string; value: string }> = [];
  const cache = new Map<string, string>();

  const store = (host: string, setCookies: string[]) => {
    for (const c of setCookies) {
      const [pair, ...attrs] = c.split(";");
      const eq = pair.indexOf("=");
      if (eq < 1) continue;
      const domainAttr = attrs.map((a) => a.trim()).find((a) => /^domain=/i.test(a));
      const domain = domainAttr ? domainAttr.slice(7).replace(/^\./, "").toLowerCase() : host;
      const name = pair.slice(0, eq).trim();
      const i = jar.findIndex((j) => j.domain === domain && j.name === name);
      if (i >= 0) jar.splice(i, 1);
      jar.push({ domain, name, value: pair.slice(eq + 1).trim() });
    }
  };

  const fetch = async (url: string, init: FetchInit = {}): Promise<FetchResponse> => {
    const u = new URL(url);
    if (!hostAllowed(u.hostname, hosts)) throw new Error(`shim: host not in permissions.hosts: ${u.hostname}`);
    const headers: Record<string, string> = { "User-Agent": USER_AGENT, ...init.headers };
    let body = init.body;
    if (body && typeof body === "object") {
      body = new URLSearchParams(body).toString();
      headers["Content-Type"] ??= "application/x-www-form-urlencoded";
    }
    if (init.cookies !== false) {
      const cookie = jar
        .filter((j) => u.hostname === j.domain || u.hostname.endsWith(`.${j.domain}`))
        .map((j) => `${j.name}=${j.value}`)
        .join("; ");
      if (cookie) headers.Cookie = headers.Cookie ? `${headers.Cookie}; ${cookie}` : cookie;
    }
    const res = await transport({ method: init.method ?? "GET", url, body, headers }, init);
    if (init.cookies !== false) store(new URL(res.url).hostname, res.setCookies);
    return res;
  };

  return {
    fetch,
    fetchAll: (reqs) =>
      Promise.all(reqs.map(([url, init]) => fetch(url, init).catch((e: Error) => ({ error: e.message })))),
    html: {
      select,
      selectAll,
      parse: (html) => ({ select: (css, o) => select(html, css, o), selectAll: (css) => selectAll(html, css) }),
    },
    crypto,
    base64: {
      encode: (s, o = {}) => {
        const out = Buffer.from(s, o.inputEncoding ?? "utf8").toString(o.urlSafe ? "base64url" : "base64");
        if (o.pad === false) return out.replace(/=+$/, "");
        return o.urlSafe && o.pad ? out.padEnd(Math.ceil(out.length / 4) * 4, "=") : out;
      },
      decode: (s, o = {}) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString(o.outputEncoding ?? "utf8"),
    },
    unpack,
    evalSandboxed: notInShim("evalSandboxed"),
    m3u8: { variants },
    browser: {
      load: async (url, o = {}) => {
        if (!m.permissions.browser) throw new Error("shim: flow.browser used without permissions.browser");
        const r = await browser(url, o);
        store(new URL(r.url).hostname, r.cookies);
        return r;
      },
    },
    // Unref'd so a pending cut-off in lib/media.ts doesn't keep a finished run alive.
    sleep: (ms) => new Promise((r) => setTimeout(r, ms).unref()),
    userAgent: USER_AGENT,
    cache: {
      get: (k) => cache.get(k) ?? null,
      set: (k, v) => void cache.set(k, v),
    },
    config: (k) => config[k] ?? m.config?.[k] ?? null,
    log: { debug() {}, info() {}, warn() {}, error() {} },
    error: {
      notFound: () => new FlowError("notFound"),
      blocked: (why) => new FlowError("blocked", why),
      network: (why) => new FlowError("network", why),
      parse: (why) => new FlowError("parse", why),
    },
  };
}
