import assert from "node:assert/strict";
import { test } from "node:test";
import { inlineCase, loadExtension, readManifest, replay, testExtension } from "./shim/case.ts";

const dir = "extractors/jkplayer";
testExtension(dir);

const url = "https://jkanime.net/jkplayer/um?e=abc";
const run = async (text: string) =>
  replay(await loadExtension(dir), readManifest(dir), inlineCase("extractor", { url, label: "JKPlayer" }, [{ method: "GET", url, status: 200, headers: {}, text }]));
const headers = { Origin: "https://jkanime.net", Referer: "https://jkanime.net/" };

// jkanime.net sits behind a Cloudflare challenge for the recorder, so both page shapes are pinned here.
test("extractors/jkplayer decodes the atob() source", async () => {
  const b64 = Buffer.from("https://cdn.tld/a/master.m3u8").toString("base64");
  assert.deepEqual(await run(`<script>player.setup({ url: atob('${b64}') });</script>`), [
    { url: "https://cdn.tld/a/master.m3u8", kind: "hls", label: "JKPlayer", headers },
  ]);
});

test("extractors/jkplayer falls back to a raw loadSource() URL", async () => {
  assert.deepEqual(await run(`<script>hls.loadSource("https:\\/\\/cdn.tld\\/b\\/index.m3u8?t=1");</script>`), [
    { url: "https://cdn.tld/b/index.m3u8?t=1", kind: "hls", label: "JKPlayer", headers },
  ]);
});

test("extractors/jkplayer reports notFound when the page has no source", async () => {
  assert.deepEqual(await run("<html></html>"), { error: "notFound" });
});
