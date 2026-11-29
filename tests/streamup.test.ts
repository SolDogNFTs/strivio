import assert from "node:assert/strict";
import { test } from "node:test";
import { inlineCase, loadExtension, readManifest, type RecordedRequest, replay, testExtension } from "./shim/case.ts";

const dir = "extractors/streamup";
testExtension(dir);

const run = async (input: unknown, requests: RecordedRequest[]) => replay(await loadExtension(dir), readManifest(dir), inlineCase("extractor", input, requests));
const payload = JSON.stringify({
  streaming_url: "https://cdn.tld/v/master.m3u8",
  default_sub_lang: "German",
  subtitles: [
    { language: "English", file_path: "https://cdn.tld/en.vtt" },
    { language: "German", file_path: "https://cdn.tld/de.vtt" },
  ],
});
const expected = (label: string) => [
  {
    url: "https://cdn.tld/v/master.m3u8",
    kind: "hls",
    label,
    subtitles: [
      { url: "https://cdn.tld/en.vtt", format: "vtt", label: "English", lang: "en" },
      { url: "https://cdn.tld/de.vtt", format: "vtt", label: "German", lang: "de", default: true },
    ],
  },
];

// Live KellerKino/KinoGer pages (the only sources of these links) are behind Cloudflare, so the two API shapes are pinned here.
test("extractors/streamup posts the file code to the Vidara API", async () => {
  const req = { method: "POST", url: "https://vidara.so/api/stream", body: '{"filecode":"abc","device":"web"}', status: 200, headers: {}, text: payload };
  assert.deepEqual(await run({ url: "https://vidara.so/e/abc", label: "Vidara" }, [req]), expected("Vidara"));
});

test("extractors/streamup reads the StreamUp ajax API", async () => {
  const req = { method: "GET", url: "https://strmup.to/ajax/stream?filecode=abc", status: 200, headers: {}, text: payload };
  assert.deepEqual(await run({ url: "https://strmup.to/v/abc", label: "StreamUp" }, [req]), expected("StreamUp"));
});
