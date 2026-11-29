import assert from "node:assert/strict";
import { test } from "node:test";
import { inlineCase, loadExtension, readManifest, replay, testExtension } from "./shim/case.ts";

testExtension("extractors/vidxgo");

// v.vidxgo.co blocks the recording network at the Cloudflare WAF, so both page shapes are built from the reference port.
const headers = { Referer: "https://v.vidxgo.co/", Origin: "https://v.vidxgo.co" };
const run = async (url: string, text: string) =>
  replay(await loadExtension("extractors/vidxgo"), readManifest("extractors/vidxgo"), inlineCase("extractor", { url, label: "VidxGo" }, [{ method: "GET", url, status: 200, headers: {}, text }]));

test("extractors/vidxgo reads the episode JSON and its expiry", async () => {
  assert.deepEqual(await run("https://v.vidxgo.co/t/11041332/1/1", String.raw`{"url":"https:\/\/cdn.tld\/hls\/index.m3u8?t=a","expire":1800000000000}`), [{ url: "https://cdn.tld/hls/index.m3u8?t=a", kind: "hls", label: "VidxGo", headers, expiresAtMs: 1800000000000 }]);
});

test("extractors/vidxgo un-XORs the film script", async () => {
  const k = "s3cr3t";
  const js = "let currentSrc = 'https://cdn.tld/f/index.m3u8?t=b'; let currentToken = 'x'; let currentExpire = 1800000000000;";
  const data = Buffer.from([...js].map((c, i) => c.charCodeAt(0) ^ k.charCodeAt(i % k.length))).toString("base64");
  const decoy = `<script>(function(){ var k = 'zz'; eval(atob('${Buffer.from("noop").toString("base64")}')); })();</script>`;
  const page = `${decoy}<script>(function(){ var k = '${k}'; eval(atob('${data}')); })();</script>`;
  assert.deepEqual(await run("https://v.vidxgo.co/20969586", page), [{ url: "https://cdn.tld/f/index.m3u8?t=b", kind: "hls", label: "VidxGo", headers, expiresAtMs: 1800000000000 }]);
});
