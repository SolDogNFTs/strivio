import { existsSync, readdirSync, readFileSync } from "node:fs";
import type { Manifest } from "../tests/shim/flow.ts";

type Repo = {
  name: string;
  key_id: string;
  config_overrides: Record<string, Record<string, unknown> & { hosts?: string[] }>;
};

export const readRepo = (): Repo => JSON.parse(readFileSync("repo.json", "utf8"));

export function listExtensions(): Array<{ dir: string; name: string; manifest: Manifest }> {
  return ["providers", "extractors"].flatMap((kind) =>
    existsSync(kind)
      ? readdirSync(kind)
          .filter((name) => existsSync(`${kind}/${name}/manifest.json`))
          .map((name) => ({ dir: `${kind}/${name}`, name, manifest: JSON.parse(readFileSync(`${kind}/${name}/manifest.json`, "utf8")) }))
      : [],
  );
}
