// Learns rotating mirror domains into repo.json config_overrides[id].hosts (G23). Run by the daily job; exits 0 either way.
import { readFileSync, writeFileSync } from "node:fs";
import { hostAllowed } from "../tests/shim/flow.ts";
import { listExtensions, readRepo } from "./extensions.ts";

// A stable page whose response names the current mirror host in `pattern` group 1, or, without a pattern, whose
// redirect target is the current host. `base` also moves the extension's base_url there (a site domain move).
type Probe = { url: string; pattern?: string; base?: boolean };
const probes: Record<string, Probe> = JSON.parse(readFileSync("tools/probes.json", "utf8"));

const repo = readRepo();
const manifests = new Map(listExtensions().map((e) => [e.manifest.id, e.manifest]));
let changed = false;
for (const [id, p] of Object.entries(probes)) {
  const m = manifests.get(id);
  if (!m) continue;
  const res = await fetch(p.url, { signal: AbortSignal.timeout(15000) }).catch(() => null);
  const text = res ? await res.text().catch(() => "") : "";
  const host = (p.pattern ? new RegExp(p.pattern).exec(text)?.[1] : res && new URL(res.url).hostname)?.toLowerCase();
  const known = [...m.permissions.hosts, ...(repo.config_overrides[id]?.hosts ?? [])];
  if (!host || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) {
    console.log(`${id}: probe found no host`);
    continue;
  }
  const o = { ...repo.config_overrides[id] };
  const base = `https://${host}`;
  const moved = p.base && (o.base_url ?? m.config?.base_url) !== base;
  const added = !hostAllowed(host, known);
  if (!moved && !added) continue;
  if (moved) o.base_url = base;
  if (added) o.hosts = [...(o.hosts ?? []), host];
  repo.config_overrides[id] = o;
  changed = true;
  console.log(`${id}: ${host}`);
}
if (changed) writeFileSync("repo.json", `${JSON.stringify(repo, null, 2)}\n`);
