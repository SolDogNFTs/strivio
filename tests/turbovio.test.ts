import assert from "node:assert/strict";
import { createCipheriv } from "node:crypto";
import { test } from "node:test";
import { inlineCase, loadExtension, readManifest, type RecordedRequest, replay, testExtension } from "./shim/case.ts";

testExtension("extractors/turbovio");

const aes = () => createCipheriv("aes-128-cbc", Buffer.from("1d54a1d53c1d56e1d6811d53c1d6831d", "hex"), Buffer.from("1f5101f5dd1f5111f6aa1f6e126a1747", "hex"));
const encrypt = (s: string) => {
  const c = aes();
  return Buffer.concat([c.update(s), c.final()]).toString("hex");
};

const run = async (tracking: string) => {
  const requests: RecordedRequest[] = [
    { method: "GET", url: "https://turboembed.com/api/stream?s=abc123", status: 200, headers: {}, text: JSON.stringify({ data: { subtitles: [{ url: "https://cdn.tld/s/en.vtt", lang: "English" }, { url: "" }] } }) },
    { method: "GET", url: `https://turboembed.com/api/stream/tracking?c=${encrypt("abc123")}`, status: 200, headers: { "x-tracking": tracking }, text: "" },
  ];
  return replay(await loadExtension("extractors/turbovio"), readManifest("extractors/turbovio"), inlineCase("extractor", { url: "https://turboembed.com/abc123", label: "Turbovio" }, requests));
};

// The recorder keeps only a few response headers, so the x-tracking payload can't be recorded; no live link was found either.
test("extractors/turbovio decrypts x-tracking and picks the first stream", async () => {
  assert.deepEqual(await run(encrypt(JSON.stringify({ stream: { tiktok: "", hls: "https://cdn.tld/h/master.m3u8", direct: "https://cdn.tld/d.m3u8" } }))), [
    {
      url: "https://cdn.tld/h/master.m3u8",
      kind: "hls",
      label: "Turbovio",
      headers: { Referer: "https://turboembed.com/" },
      subtitles: [{ url: "https://cdn.tld/s/en.vtt", format: "vtt", label: "English", lang: "en" }],
    },
  ]);
});

test("extractors/turbovio maps an undecryptable x-tracking to a parse error", async () => {
  assert.deepEqual(await run("00ff"), { error: "parse" });
});
