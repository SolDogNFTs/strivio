import assert from "node:assert/strict";
import { test } from "node:test";
import { rot } from "../lib/page.ts";
import { inlineCase, loadExtension, readManifest, replay, testExtension } from "./shim/case.ts";

testExtension("extractors/voe");

// Inverse of the site's obfuscation, so the decode is pinned without a recording (live URLs embed the client IP).
const encode = (json: string) => {
  const reversed = [...Buffer.from(json).toString("base64")].reverse().join("");
  const b64 = Buffer.from(reversed.replace(/[\s\S]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 3))).toString("base64");
  return rot(`${b64.slice(0, 4)}@$${b64.slice(4)}`, 13);
};

const run = async (payload: object) => {
  const blob = encode(JSON.stringify(payload));
  const c = inlineCase("extractor", { url: "https://voe.sx/e/abc", label: "Voe" }, [
    { method: "GET", url: "https://voe.sx/e/abc", status: 200, headers: {}, text: "<script>window.location.href = 'https://caseyseemavoid.com/e/abc';</script>" },
    { method: "GET", url: "https://caseyseemavoid.com/e/abc", status: 200, headers: {}, text: `<script>var base = 'https://caseyseemavoid.com';</script><script type="application/json">["${blob}"]</script>` },
  ]);
  return replay(await loadExtension("extractors/voe"), readManifest("extractors/voe"), c);
};

test("extractors/voe follows the mirror redirect and decodes the payload", async () => {
  assert.deepEqual(await run({ source: "https://cdn.tld/v/master.m3u8", captions: [{ file: "/vtt/a_eng.vtt", label: "English", default: true }] }), [
    {
      url: "https://cdn.tld/v/master.m3u8",
      kind: "hls",
      label: "Voe",
      subtitles: [{ url: "https://caseyseemavoid.com/vtt/a_eng.vtt", format: "vtt", label: "English", lang: "en", default: true }],
    },
  ]);
});

test("extractors/voe rejects a non-http source", async () => {
  assert.deepEqual(await run({ source: "javascript:alert(1)" }), { error: "notFound" });
});

test("extractors/voe reports the signed bot-check redirect as blocked", async () => {
  const c = inlineCase("extractor", { url: "https://sandratableother.com/e/abc", label: "Voe" }, [
    { method: "GET", url: "https://sandratableother.com/e/abc", status: 200, headers: {}, text: "<script>location.replace('https://sandratableother.com/e/abc?ch=1&js=eyJ');</script>" },
  ]);
  assert.deepEqual(await replay(await loadExtension("extractors/voe"), readManifest("extractors/voe"), c), { error: "blocked" });
});
