import { createHash } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { build } from "esbuild";
import { hostAllowed, type Manifest } from "../tests/shim/flow.ts";
import { listExtensions, readRepo } from "./extensions.ts";

const CREDENTIAL = /-----BEGIN|\b[A-Z][A-Z0-9]*_(TOKEN|SECRET|PASSWORD|API_KEY)\b/;

function check(name: string, m: Manifest, js: string, extraHosts: string[]): string[] {
  const errors: string[] = [];
  if (m.id !== `dev.strivio.${m.kind}.${name}`) errors.push(`id must be dev.strivio.${m.kind}.${name}`);
  if (m.api !== "0.2") errors.push("api must be 0.2");
  if (!/^\d+\.\d+\.\d+$/.test(m.version)) errors.push("version must be x.y.z");
  if (m.kind === "extractor" && !m.handles?.length) errors.push("extractors need handles");
  if (/\beval\s*\(|\bFunction\s*\(|\bimport\s*\(/.test(js)) errors.push("bundle contains eval/Function/import()");
  if (/\bflow\.browser\b/.test(js) && !m.permissions.browser) errors.push("flow.browser without permissions.browser");
  const hosts = [...m.permissions.hosts, ...extraHosts];
  for (const [, host] of js.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) {
    if (!hostAllowed(host.toLowerCase(), hosts)) errors.push(`URL host not in permissions.hosts: ${host}`);
  }
  if (CREDENTIAL.test(JSON.stringify(m.config ?? {}))) errors.push("config looks like a credential");
  return errors.map((e) => `${name}: ${e}`);
}

const repo = readRepo();
const errors: string[] = [];
rmSync("dist", { recursive: true, force: true });
mkdirSync("dist");
const seen = new Set<string>();
for (const { dir, name, manifest } of listExtensions()) {
  if (seen.has(name)) errors.push(`${name}: name used by both a provider and an extractor`);
  seen.add(name);
  const out = await build({
    entryPoints: [`${dir}/src/index.ts`],
    bundle: true,
    format: "esm",
    target: "es2020",
    platform: "neutral",
    minify: true,
    write: false,
    logLevel: "silent",
  });
  const js = out.outputFiles[0].text;
  errors.push(...check(name, manifest, js, repo.config_overrides[manifest.id]?.hosts ?? []));
  mkdirSync(`dist/${name}`, { recursive: true });
  writeFileSync(`dist/${name}/${name}.js`, js);
  const sha256 = createHash("sha256").update(js).digest("hex");
  writeFileSync(`dist/${name}/manifest.json`, JSON.stringify({ ...manifest, main: `${name}.js`, sha256 }, null, 2));
}
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log(`built ${seen.size} extensions`);
