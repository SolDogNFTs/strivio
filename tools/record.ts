// node tools/record.ts <extractors/x|providers/x> <case> '<input json>' [--health] [--keep a,b] [--config k=v,...]
// node tools/record.ts <providers/x> <case> --sections   records the provider's browse sections instead of a resolve.
// node tools/record.ts <dir> <case> --refresh   re-derives `expect` from the case's recorded responses, offline.
// RECORD_SCRUB=comma,list adds values to redact (e.g. your public IP).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { type Case, deterministic, invoke, loadExtension, readManifest, type RecordedBrowser, type RecordedRequest, replay } from "../tests/shim/case.ts";
import { randomOutputs } from "../tests/shim/crypto.ts";
import { createFlow, FlowError } from "../tests/shim/flow.ts";
import { liveFetch } from "../tests/shim/live.ts";
import { scrub } from "../tests/shim/scrub.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { health: { type: "boolean" }, keep: { type: "string" }, config: { type: "string" }, refresh: { type: "boolean" }, sections: { type: "boolean" } },
});
const [dir, name, inputJson] = positionals;
if (!dir || !name || (!inputJson && !values.refresh && !values.sections)) throw new Error("usage: record.ts <dir> <case> '<input json>' | --sections | --refresh");

const m = readManifest(dir);
const ext = await loadExtension(dir);
const outFile = `tests/fixtures/${dir.split("/")[1]}/${name}.json`;

// For output-only code changes when the site can't be re-recorded (e.g. its live URLs now embed the client IP).
if (values.refresh) {
  const old: Case = JSON.parse(readFileSync(outFile, "utf8"));
  writeFileSync(outFile, `${JSON.stringify({ ...old, expect: await replay(ext, m, old) }, null, 2)}\n`);
  console.log(`${outFile}: expect refreshed from ${old.requests?.length ?? 0} recorded requests`);
  process.exit(0);
}
const config = Object.fromEntries((values.config ?? "").split(",").filter(Boolean).map((kv) => kv.split("=", 2)));
const requests: RecordedRequest[] = [];
// Node has no browser: a browser.load is recorded as refused, so replay reproduces the same `blocked`.
const pages: RecordedBrowser[] = [];
const inFlight = new Set<Promise<unknown>>();
const recording = createFlow(m, config, async (r, init) => {
  const base = { method: r.method, url: r.url, ...(r.body !== undefined && { body: r.body }) };
  const live = liveFetch(r, init);
  inFlight.add(live);
  const res = await live.finally(() => inFlight.delete(live)).catch((e: Error) => {
    requests.push({ ...base, status: 0, headers: {}, text: "", error: e.message.replace(/^network: /, "") });
    throw e;
  });
  requests.push({
    ...base,
    status: res.status,
    ...(res.url !== r.url && { url_final: res.url }),
    headers: res.headers,
    ...(res.setCookies.length && { setCookies: res.setCookies }),
    text: res.text,
  });
  return res;
}, async (url, o) => {
  pages.push({ url, ...o, finalUrl: url, html: "", cookies: [], error: "no browser in the recorder; record with flow-ext" });
  throw new FlowError("blocked", "no browser in the recorder");
});
(globalThis as { flow?: unknown }).flow = recording;

const now = Date.now();
const kind = values.sections ? "sections" : m.kind;
const input = values.sections ? null : JSON.parse(inputJson);
const expect = await deterministic(now, 1, () => invoke(ext, kind, input)).then(
  (r) => JSON.parse(JSON.stringify(r)),
  (e: unknown) => {
    if (e instanceof FlowError) return { error: e.kind };
    throw e;
  },
);

// Servers that answered after lib/media.ts's cut-off are still recorded; replay gets them in time, so it sets `expect`.
const late = inFlight.size;
await Promise.allSettled([...inFlight]);
for (const r of requests) if (r.body && [...randomOutputs].some((v) => r.body!.includes(v))) r.matchBody = false;

const raw: Case = {
  format: 1,
  kind,
  recorded: new Date(now).toISOString().slice(0, 10),
  ...(values.health && { health: true }),
  now,
  seed: 1,
  ...(Object.keys(config).length && { config }),
  input,
  requests,
  ...(pages.length && { browser: pages }),
  expect,
};
const extra = (process.env.RECORD_SCRUB ?? "").split(",").filter(Boolean);
const keep = (values.keep ?? "").split(",").filter(Boolean);
// Values that also come out of a ciphertext can't be redacted consistently; drop them from redaction until replay matches.
const keepValues: string[] = [];
if (late) {
  raw.expect = await replay(ext, m, raw);
  console.log(`${late} request(s) answered after the call returned; expect taken from replay`);
}
let c: Case;
for (;;) {
  const { case: scrubbed, redacted } = scrub(structuredClone(raw), keep, extra, keepValues);
  c = scrubbed;
  const got = JSON.stringify(await replay(ext, m, c));
  if (got === JSON.stringify(c.expect)) break;
  const broken = [...redacted].filter(([, name]) => JSON.stringify(c.expect).includes(name) && !got.includes(name)).map(([v]) => v);
  if (!broken.length) throw new Error("scrubbed case no longer replays; pass the field that broke it with --keep <name>");
  keepValues.push(...broken);
}
const json = JSON.stringify(c, null, 2);
// An IPv4's first two octets also count, with any separator: hosts embed truncated or dashed client IPs.
const probes = extra.map((v) => {
  const ip = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(v);
  return ip ? new RegExp(`(^|\\D)${ip[1]}\\D{1,3}${ip[2]}(\\D|$)`) : new RegExp(v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
});
const leaked = probes.filter((r) => r.test(json));
if (leaked.length) throw new Error(`${leaked.length} RECORD_SCRUB value(s) survive inside decrypted output; not writing the case`);
if (json.length > 2_000_000) throw new Error(`case is ${json.length} bytes (cap 2 MB); record a smaller title`);
const outDir = outFile.slice(0, outFile.lastIndexOf("/"));
if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });
writeFileSync(outFile, `${json}\n`);
console.log(`${outFile}: ${requests.length} requests, expect ${JSON.stringify(c.expect).slice(0, 200)}`);
