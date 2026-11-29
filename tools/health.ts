// Live health check: runs every `health: true` case against the real sites and writes dist/status.json.
// node tools/health.ts [previous-status.json]   (never fails the build; status is advisory)
import type { Source, Stream } from "@flow-ext/types";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { type Extension, invoke, loadCases, loadExtension } from "../tests/shim/case.ts";
import { createFlow, FlowError, hostAllowed, type Manifest } from "../tests/shim/flow.ts";
import { liveFetch, noBrowser } from "../tests/shim/live.ts";
import { listExtensions } from "./extensions.ts";

type Status = "ok" | "empty" | "blocked" | "error";
type Entry = { status: Status; ms: number; since: string };

const live = (m: Manifest, config: Record<string, string>) => createFlow(m, config, liveFetch, noBrowser);
const run = (ext: Extension, m: Manifest, kind: "provider" | "extractor", input: unknown, config: Record<string, string> = {}) => {
  (globalThis as { flow?: unknown }).flow = live(m, config);
  return invoke(ext, kind, input) as Promise<Array<Source | Stream>>;
};

const all = listExtensions();
const extractors = await Promise.all(
  all.filter((e) => e.manifest.kind === "extractor").map(async (e) => ({ ...e, ext: await loadExtension(e.dir) })),
);

// One hop through our extractors, as the host routes Sources.
const isStream = (x: Source | Stream): x is Stream => "kind" in x;

async function firstStream(items: Array<Source | Stream>): Promise<Stream | undefined> {
  for (const item of items) {
    if (isStream(item)) return item;
    const host = new URL(item.url).hostname;
    const x = extractors.find((e) => hostAllowed(host, e.manifest.handles ?? []));
    if (!x) continue;
    const got = await run(x.ext, x.manifest, "extractor", item).catch((): Array<Source | Stream> => []);
    const s = got.find(isStream);
    if (s) return s;
  }
}

async function responds(s: Stream): Promise<boolean> {
  const res = await fetch(s.url, { method: s.kind === "hls" ? "GET" : "HEAD", headers: s.headers, signal: AbortSignal.timeout(15000) }).catch(() => null);
  if (!res || res.status >= 400) return false;
  return s.kind !== "hls" || (await res.text()).trimStart().startsWith("#EXTM3U");
}

async function check(dir: string, m: Manifest): Promise<{ status: Status; ms: number } | undefined> {
  const cases = loadCases(dir.split("/")[1]).filter(([, c]) => c.health);
  if (!cases.length) return;
  const ext = await loadExtension(dir);
  const start = Date.now();
  let status: Status = "empty";
  for (const [, c] of cases) {
    try {
      const s = await firstStream(await run(ext, m, c.kind as "provider" | "extractor", c.input, c.config));
      status = s ? ((await responds(s)) ? "ok" : "error") : "empty";
    } catch (e) {
      status = e instanceof FlowError && e.kind === "blocked" ? "blocked" : "error";
    }
    if (status === "ok") break;
  }
  return { status, ms: Date.now() - start };
}

const prevPath = process.argv[2];
const prev: Record<string, Entry> = prevPath && existsSync(prevPath) ? JSON.parse(readFileSync(prevPath, "utf8")).extensions : {};
const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
const out: Record<string, Entry> = {};
for (const { dir, manifest } of all) {
  const r = await check(dir, manifest);
  if (!r) continue;
  out[manifest.id] = { ...r, since: prev[manifest.id]?.status === r.status ? prev[manifest.id].since : now };
  console.log(`${manifest.id.padEnd(40)} ${r.status.padEnd(8)} ${r.ms} ms`);
}
mkdirSync("dist", { recursive: true });
writeFileSync("dist/status.json", JSON.stringify({ checked: now, extensions: out }, null, 2));
