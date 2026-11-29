import assert from "node:assert/strict";
import { test } from "node:test";
import { rot } from "../lib/page.ts";
import { inlineCase, loadExtension, readManifest, replay, testExtension } from "./shim/case.ts";

testExtension("extractors/closeload");

// Inverse of the page decoder (mix with acc 5/+3, then rot13 → reverse → base64); no public closeload embed link was found to record.
function encode(url: string): string {
  let acc = 5;
  const mixed = [...url].map((c) => {
    acc = (acc + 3) % 256;
    const b = c.charCodeAt(0) ^ acc;
    acc = (acc + b) % 256;
    return String.fromCharCode(b);
  });
  return Buffer.from([...rot(mixed.join(""), 13)].reverse().join(""), "latin1").toString("base64");
}

test("extractors/closeload replays the page's dc_ decoder", async () => {
  const b64 = encode("https://cdn.tld/hls/master.m3u8");
  const fn = `function dc_x1(value_parts){var value=atob(value_parts.join(''));value=value.split('').reverse().join('');value=value.replace(/[a-zA-Z]/g,function(c){var base=c<='Z'?65:97;var o=c.charCodeAt(0);return String.fromCharCode((o - base + 13) % 26 + base)});var unmix='';var acc = 5;for(var i=0;i<value.length;i++){acc = (acc + 3) % 256;}return unmix;}`;
  const page = `<script>${fn} var src = dc_x1(["${b64.slice(0, 10)}", "${b64.slice(10)}"]);</script>`;
  const url = "https://closeload.top/video/embed/abc/";
  const c = inlineCase("extractor", { url, label: "Closeload" }, [{ method: "GET", url, status: 200, headers: {}, text: page }]);
  assert.deepEqual(await replay(await loadExtension("extractors/closeload"), readManifest("extractors/closeload"), c), [
    { url: "https://cdn.tld/hls/master.m3u8", kind: "hls", label: "Closeload", headers: { Referer: "https://closeload.top/" } },
  ]);
});
