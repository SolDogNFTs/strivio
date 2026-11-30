import type { BrowserOpts, BrowserResult, ErrorKind, Extractor, FetchResponse, Provider } from "@flow-ext/types";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { createFlow, FlowError, type Manifest, type Req } from "./flow.ts";

export type RecordedRequest = {
  method: string;
  url: string;
  body?: string;
  matchBody?: boolean;
  status: number;
  url_final?: string;
  headers: Record<string, string>;
  setCookies?: string[];
  text: string;
  error?: string;
};

export type RecordedBrowser = BrowserOpts & {
  url: string;
  finalUrl: string;
  html: string;
  cookies: string[];
  requests?: string[];
  fetched?: { status: number; text: string };
  error?: string;
};

export type Case = {
  format: 1;
  kind: "provider" | "extractor" | "playlist" | "sections";
  recorded: string;
  health?: boolean;
  now: number;
  seed: number;
  config?: Record<string, string>;
  input: unknown;
  requests?: RecordedRequest[];
  browser?: RecordedBrowser[];
  expect: unknown;
};

export type Extension = Provider | Extractor;

const ROOT = new URL("../../", import.meta.url);

export const readManifest = (dir: string): Manifest =>
  JSON.parse(readFileSync(new URL(`${dir}/manifest.json`, ROOT), "utf8"));

export const loadExtension = async (dir: string): Promise<Extension> =>
  (await import(new URL(`${dir}/src/index.ts`, ROOT).href)).default;

export function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function deterministic<T>(now: number, seed: number, run: () => Promise<T>): Promise<T> {
  const RealDate = Date;
  const realRandom = Math.random;
  globalThis.Date = class extends RealDate {
    constructor(v?: number | string | Date) {
      super(v ?? now);
    }
    static override now = () => now;
  } as DateConstructor;
  Math.random = mulberry32(seed);
  try {
    return await run();
  } finally {
    globalThis.Date = RealDate;
    Math.random = realRandom;
  }
}

const browserKey = (url: string, o: BrowserOpts) =>
  JSON.stringify([url, o.waitForSelector, o.waitForCookie, o.captureRequests, o.fetch?.url]);

export async function invoke(ext: Extension, kind: Case["kind"], input: unknown): Promise<unknown> {
  if (kind === "playlist") {
    const { text, url, hook } = input as { text: string; url: string; hook: unknown };
    return (ext as Extractor).playlist!(text, { url, hook });
  }
  if (kind === "sections") return (ext as Provider).sections!();
  return kind === "provider" ? (ext as Provider).resolve(input as never) : (ext as Extractor).extract(input as never);
}

export async function replay(ext: Extension, m: Manifest, c: Case): Promise<unknown> {
  if (c.format !== 1) throw new Error(`unknown fixture format ${c.format}`);
  const requests = c.requests ?? [];
  const pages = c.browser ?? [];
  const used = new Set<object>();
  const missed: string[] = [];
  const take = <T extends object>(list: T[], hit: (x: T) => boolean, what: string): T => {
    const found = list.find((x) => !used.has(x) && hit(x));
    if (!found) {
      missed.push(what);
      throw new Error(`unrecorded ${what}`);
    }
    used.add(found);
    return found;
  };
  const transport = async (r: Req): Promise<FetchResponse> => {
    const rec = take(
      requests,
      (x) => x.method === r.method && x.url === r.url && (x.matchBody === false || (x.body ?? undefined) === r.body),
      `request ${r.method} ${r.url}`,
    );
    if (rec.error) throw new FlowError("network", rec.error);
    return { status: rec.status, url: rec.url_final ?? rec.url, headers: rec.headers, setCookies: rec.setCookies ?? [], text: rec.text };
  };
  const browser = async (url: string, o: BrowserOpts): Promise<BrowserResult> => {
    const key = browserKey(url, o);
    const rec = take(pages, (x) => browserKey(x.url, x) === key, `browser.load ${url}`);
    if (rec.error) throw new FlowError("blocked", rec.error);
    return { url: rec.finalUrl, html: rec.html, cookies: rec.cookies, requests: rec.requests, fetched: rec.fetched };
  };
  (globalThis as { flow?: unknown }).flow = createFlow(m, c.config ?? {}, transport, browser);
  const result = await deterministic(c.now, c.seed, () => invoke(ext, c.kind, c.input)).then(
    (r) => JSON.parse(JSON.stringify(r)),
    (e: unknown) => {
      if (e instanceof FlowError) return { error: e.kind satisfies ErrorKind };
      throw e;
    },
  );
  // An extension may catch the miss, so it is checked again here.
  assert.deepEqual(missed, [], "unrecorded calls");
  const unused = [...requests, ...pages].filter((x) => !used.has(x)).map((x) => x.url);
  assert.deepEqual(unused, [], "recorded but never requested");
  return result;
}

export function loadCases(name: string): Array<[string, Case]> {
  const dir = new URL(`tests/fixtures/${name}/`, ROOT);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => [f.slice(0, -5), JSON.parse(readFileSync(new URL(f, dir), "utf8"))]);
}

// One node:test per recorded case of the extension in `dir` (e.g. "extractors/jw").
export function testExtension(dir: string): void {
  const m = readManifest(dir);
  const cases = loadCases(dir.split("/")[1]);
  test(`${dir} has recorded fixtures`, () => assert.ok(cases.length > 0, "record at least one case with tools/record.ts"));
  for (const [name, c] of cases) {
    test(`${dir} ${name}`, async () => assert.deepEqual(await replay(await loadExtension(dir), m, c), c.expect));
  }
}

// A hand-built case for inline synthetic tests (paths no live recording can cover).
export const inlineCase = (kind: Case["kind"], input: unknown, requests: RecordedRequest[] = [], extra: Partial<Case> = {}): Case => ({
  format: 1,
  kind,
  recorded: "2026-11-28",
  now: 0,
  seed: 1,
  input,
  requests,
  expect: null,
  ...extra,
});

export const testManifest = (hosts: string[], extra: Partial<Manifest> = {}): Manifest => ({
  id: "dev.strivio.extractor.test",
  name: "Test",
  version: "1.0.0",
  api: "0.2",
  kind: "extractor",
  languages: [],
  permissions: { hosts, eval: false, browser: false },
  ...extra,
});
