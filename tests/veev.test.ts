import assert from "node:assert/strict";
import { test } from "node:test";
import { inlineCase, loadExtension, readManifest, replay } from "./shim/case.ts";

// Synthetic only: the decoded `ch` of a live Veev page embeds the client IP, so no recording can be kept.
// "plain" decodes to itself and is skipped; "1Ā1" LZW-decodes to "1111" (one op: 1 = reverse, then hex → utf8); dv is the reversed hex of the URL.
const dvOf = (url: string) => [...Buffer.from(url).toString("hex")].reverse().join("");
const page = `<script>var x = {fc: "plain", y: 1}; window.fc = "1Ā1";</script>`;
const api = (file: object) => ({
  method: "GET",
  url: "https://veev.to/dl?op=player_api&cmd=gi&file_code=abc&r=https%3A%2F%2Fsite.tld%2F&ch=1111&ie=1",
  status: 200,
  headers: {},
  text: JSON.stringify({ file }),
});
const ext = await loadExtension("extractors/veev");
const run = (file: object) =>
  replay(
    ext,
    readManifest("extractors/veev"),
    inlineCase("extractor", { url: "https://veev.to/d/abc", label: "Veev", headers: { Referer: "https://site.tld/" } }, [
      { method: "GET", url: "https://veev.to/e/abc", status: 200, headers: {}, text: page },
      api(file),
    ]),
  );

test("extractors/veev decodes ch and dv into the file URL", async () => {
  assert.deepEqual(await run({ file_status: "OK", file_mime_type: "video/x-matroska", dv: [{ s: dvOf("https://cdn.tld/v/abc") }] }), [
    { url: "https://cdn.tld/v/abc", kind: "mp4", label: "Veev", headers: { Referer: "https://site.tld/", Origin: "https://site.tld" } },
  ]);
});

test("extractors/veev maps a deleted file to notFound", async () => {
  assert.deepEqual(await run({ file_status: "deleted" }), { error: "notFound" });
});

test("extractors/veev rejects a decoded URL that isn't http(s)", async () => {
  assert.deepEqual(await run({ file_status: "OK", dv: [{ s: dvOf("javascript:alert(1)") }] }), { error: "parse" });
});
