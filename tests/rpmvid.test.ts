import assert from "node:assert/strict";
import { createCipheriv } from "node:crypto";
import { test } from "node:test";
import { inlineCase, loadExtension, readManifest, type RecordedRequest, replay, testExtension } from "./shim/case.ts";

testExtension("extractors/rpmvid");

const dir = "extractors/rpmvid";
const { key, iv } = readManifest(dir).config!;
const encrypt = (o: object) => {
  const c = createCipheriv("aes-128-cbc", Buffer.from(key), Buffer.from(iv));
  return Buffer.concat([c.update(JSON.stringify(o)), c.final()]).toString("hex");
};
const run = async (requests: RecordedRequest[]) => replay(await loadExtension(dir), readManifest(dir), inlineCase("extractor", { url: "https://rpmvid.com/#abc", label: "Rpmvid" }, requests));
const unresolved = { method: "GET", url: "https://rpmvid.com/api/public/resolve?file1=abc", status: 404, headers: {}, text: '{"ok":false,"error":"not found"}' };
const video = (o: object) => ({ method: "GET", url: "https://rpmvid.com/api/v1/video?id=abc&w=1920&h=1080&r=", status: 200, headers: {}, text: encrypt(o) });

// No live id has been found (every alias's /api/v1/video route currently 404s); these pin the resolver hop and the AES payload paths.
test("extractors/rpmvid hands a resolved link back to the router", async () => {
  const resolved = { ...unresolved, status: 200, text: '{"ok":true,"url":null,"link2":"https://turbovid.tld/e/xyz"}' };
  assert.deepEqual(await run([resolved]), [{ url: "https://turbovid.tld/e/xyz", label: "Rpmvid" }]);
});

test("extractors/rpmvid ignores a resolved link that isn't https", async () => {
  const resolved = { ...unresolved, status: 200, text: '{"ok":true,"url":"javascript:x","link2":"http://turbovid.tld/e/xyz"}' };
  assert.deepEqual(await run([resolved, video({ source: "https://cdn.tld/v.mp4" })]), [
    { url: "https://cdn.tld/v.mp4", kind: "mp4", label: "Rpmvid", headers: { Referer: "https://rpmvid.com" } },
  ]);
});

test("extractors/rpmvid decrypts the cf payload, sets expiry and the default subtitle", async () => {
  const payload = video({
    cf: "https://cdn.tld/v/master.m3u8",
    cfExpire: "tok::1800000000",
    subtitle: { "English [CC]": "https://cdn.tld/en.vtt", English: "https://cdn.tld/en2.vtt" },
    defaultSubtitle: { defaultSubtitle: "English" },
  });
  assert.deepEqual(await run([unresolved, payload]), [
    {
      url: "https://cdn.tld/v/master.m3u8?t=tok&e=1800000000",
      kind: "hls",
      label: "Rpmvid",
      headers: { Referer: "https://rpmvid.com", Origin: "https://rpmvid.com" },
      expiresAtMs: 1800000000000,
      subtitles: [
        { url: "https://cdn.tld/en.vtt", format: "vtt", label: "English [CC]", lang: "en", default: true },
        { url: "https://cdn.tld/en2.vtt", format: "vtt", label: "English", lang: "en" },
      ],
    },
  ]);
});

test("extractors/rpmvid rewrites the TikTok hls path", async () => {
  const payload = video({ hlsVideoTiktok: "/hls/abc/master.m3u8", streamingConfig: JSON.stringify({ adjust: { Tiktok: { domain: "tt.tld", params: { v: "7" } } } }) });
  assert.deepEqual(await run([unresolved, payload]), [
    { url: "https://rpmvid.com/hlsmod/tt.tld/abc/master.m3u8?v=7", kind: "hls", label: "Rpmvid", headers: { Referer: "https://rpmvid.com" } },
  ]);
});

test("extractors/rpmvid rejects a non-string cf and a non-http source", async () => {
  assert.deepEqual(await run([unresolved, video({ cf: 1, source: "ftp://cdn.tld/v.mp4" })]), { error: "notFound" });
});

test("extractors/rpmvid maps an undecryptable payload to a parse error", async () => {
  assert.deepEqual(await run([unresolved, { ...video({}), text: "00ff" }]), { error: "parse" });
});
