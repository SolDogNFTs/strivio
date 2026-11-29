import assert from "node:assert/strict";
import { test } from "node:test";
import { decryptJson } from "../lib/decrypt.ts";
import { isHttpUrl, KEYED_MEDIA, originHeaders, rot, unslash, withDefault, withUnpacked } from "../lib/page.ts";
import { HEX, randomString } from "../lib/random.ts";
import { createFlow } from "./shim/flow.ts";
import { testManifest } from "./shim/case.ts";

(globalThis as { flow?: unknown }).flow = createFlow(testManifest([]), {}, async () => assert.fail(), async () => assert.fail());

test("page.originHeaders sends the page origin as Referer and Origin", () => {
  assert.deepEqual(originHeaders("https://a.tld/e/x?y=1"), { Referer: "https://a.tld/", Origin: "https://a.tld" });
});

test("page.withUnpacked appends the unpacked script and unslash unescapes", () => {
  const packed = `eval(function(p,a,c,k,e,d){}('0 1',2,2,'var|x'.split('|'),0,{}))`;
  assert.equal(withUnpacked(packed), `${packed}\nvar x`);
  assert.equal(withUnpacked("plain"), "plain\n");
  assert.equal(unslash(String.raw`https:\/\/c.tld\/a`), "https://c.tld/a");
});

test("page.rot rotates letters only, both cases", () => {
  assert.equal(rot("Hello, World-9", 13), "Uryyb, Jbeyq-9");
  assert.equal(rot(rot("abcXYZ", 3), 23), "abcXYZ");
});

test("page.KEYED_MEDIA reads keyed m3u8/mp4 URLs, not hosts named mp4", () => {
  const hit = (s: string) => KEYED_MEDIA.exec(s)?.[1];
  assert.equal(hit(`{"file": "/hls/a/master.m3u8?t=1"}`), "/hls/a/master.m3u8?t=1");
  assert.equal(hit(`hls4: 'https://c.tld/b.mp4'`), "https://c.tld/b.mp4");
  assert.equal(hit(`var source = "https://c.tld/c.m3u8"`), "https://c.tld/c.m3u8");
  assert.equal(hit(`<script src="https://www.mp4upload.com/video.min.js">`), undefined);
});

test("page.isHttpUrl accepts only http(s) strings", () => {
  assert.deepEqual(["https://a.tld", "HTTP://a.tld", "javascript:x", "//a.tld", 1, undefined].map(isHttpUrl), [true, true, false, false, false, false]);
});

test("page.withDefault marks only the first matching label", () => {
  assert.deepEqual(withDefault([["https://c.tld/a.vtt", "English [CC]"], ["https://c.tld/b.vtt", "English"], ["https://c.tld/c.srt", undefined]], "English"), [
    { url: "https://c.tld/a.vtt", format: "vtt", label: "English [CC]", lang: "en", default: true },
    { url: "https://c.tld/b.vtt", format: "vtt", label: "English", lang: "en" },
    { url: "https://c.tld/c.srt", format: "srt" },
  ]);
  assert.equal(withDefault([["https://c.tld/a.vtt", "German"]]).some((s) => s.default), false);
});

test("random.randomString draws n characters from the alphabet", () => {
  assert.match(randomString(32, HEX), /^[0-9a-f]{32}$/);
  assert.match(randomString(10), /^[A-Za-z0-9]{10}$/);
});

test("decrypt.decryptJson maps decrypt and JSON failures to parse errors", () => {
  assert.deepEqual(decryptJson(() => '{"a":1}', "x"), { a: 1 });
  for (const run of [() => { throw new Error("bad key"); }, () => "not json"]) {
    assert.throws(() => decryptJson(run, "x"), (e) => (e as { kind: string }).kind === "parse");
  }
});
