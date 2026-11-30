import { createHash, createPrivateKey, createPublicKey, sign } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { listExtensions, readRepo } from "./extensions.ts";

type Entry = { id: string; version: string; kind: string; manifest: string; manifest_sha256: string; main: string; sha256: string };

// Sorted keys, no whitespace: the signed bytes must be reproducible.
const canonical = (v: unknown): string =>
  Array.isArray(v)
    ? `[${v.map(canonical).join(",")}]`
    : v && typeof v === "object"
      ? `{${Object.keys(v)
          .sort()
          .map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`)
          .join(",")}}`
      : JSON.stringify(v);

const keyPath = process.env.STRIVIO_SIGNING_KEY;
if (!keyPath) throw new Error("STRIVIO_SIGNING_KEY must point to the Ed25519 private key (PKCS#8 PEM)");
const key = createPrivateKey(readFileSync(keyPath));
const pubkey = Buffer.from(createPublicKey(key).export({ format: "jwk" }).x!, "base64url").toString("base64");

// The manifest grants hosts, eval and browser, so its exact uploaded bytes are pinned in the signed index too.
const extensions: Entry[] = listExtensions().map(({ name }) => {
  const bytes = readFileSync(`dist/${name}/manifest.json`);
  const m = JSON.parse(bytes.toString("utf8"));
  const manifest_sha256 = createHash("sha256").update(bytes).digest("hex");
  return { id: m.id, version: m.version, kind: m.kind, manifest: `${name}/manifest.json`, manifest_sha256, main: `${name}/${m.main}`, sha256: m.sha256 };
});

// The live index, downloaded by the workflow, catches a changed bundle or manifest that kept its version.
const previousPath = process.argv[2];
if (previousPath && existsSync(previousPath)) {
  const prev = JSON.parse(Buffer.from(JSON.parse(readFileSync(previousPath, "utf8")).payload, "base64").toString("utf8"));
  const changed = (e: Entry, p: Entry) => p.sha256 !== e.sha256 || (p.manifest_sha256 !== undefined && p.manifest_sha256 !== e.manifest_sha256);
  const stale = extensions.filter((e) => prev.extensions.some((p: Entry) => p.id === e.id && p.version === e.version && changed(e, p)));
  if (stale.length) throw new Error(`bump the version of: ${stale.map((e) => e.id).join(", ")}`);
}

const repo = readRepo();
const payload = Buffer.from(
  canonical({
    name: repo.name,
    api: "0.2",
    key_id: repo.key_id,
    pubkey,
    updated: new Date().toISOString().replace(/\.\d+Z$/, "Z"),
    status: "status.json",
    extensions,
    config_overrides: repo.config_overrides,
  }),
);
writeFileSync(
  "dist/index.json",
  JSON.stringify({ key_id: repo.key_id, payload: payload.toString("base64"), sig: sign(null, payload, key).toString("base64") }),
);
console.log(`signed ${extensions.length} extensions as ${repo.key_id}`);
