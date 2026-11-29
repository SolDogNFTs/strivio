// Copies the live signed site into dist/ so the daily job can redeploy it with a new status.json without re-signing.
// node tools/fetch-site.ts <pages base url>
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const base = process.argv[2]?.replace(/\/$/, "");
if (!base) throw new Error("usage: fetch-site.ts <base url>");
const get = async (path: string) => {
  const res = await fetch(`${base}/${path}`);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  const text = await res.text();
  mkdirSync(dirname(`dist/${path}`), { recursive: true });
  writeFileSync(`dist/${path}`, text);
  return text;
};
const envelope = JSON.parse(await get("index.json"));
const payload = JSON.parse(Buffer.from(envelope.payload, "base64").toString("utf8"));
for (const e of payload.extensions as Array<{ manifest: string; main: string }>) await Promise.all([get(e.manifest), get(e.main)]);
await get("status.json").catch(() => "");
console.log(`fetched ${payload.extensions.length} extensions`);
