import assert from "node:assert/strict";
import { createCipheriv } from "node:crypto";
import { test } from "node:test";
import { inlineCase, loadExtension, readManifest, type RecordedRequest, replay } from "./shim/case.ts";
import { evp } from "./shim/crypto.ts";

// megacloud.blog accepts TCP but never answers from the recording network and videostr.net is parked, so nothing can be recorded.
const opensslEncrypt = (pass: string, text: string) => {
  const salt = Buffer.from("0011223344556677", "hex");
  const { key, iv } = evp(Buffer.from(pass), salt);
  const c = createCipheriv("aes-256-cbc", key, iv);
  return Buffer.concat([Buffer.from("Salted__"), salt, c.update(text), c.final()]).toString("base64");
};

// Hide `pass` in the ciphertext the way the site does: chunk i of length len goes at position start (relative to the cleaned string).
const hide = (cipher: string, pass: string, pairs: Array<[number, number]>) => {
  let out = cipher;
  let used = 0;
  let offset = 0;
  for (const [start, len] of pairs) {
    out = out.slice(0, start + offset) + pass.slice(used, used + len) + out.slice(start + offset);
    used += len;
    offset += len;
  }
  return out;
};

const embed = "https://megacloud.blog/embed-2/v3/e-1/AbC123?k=1";
const page = `<script>window._xy_ws = { a: "tokenPartOne", b: "tokenPartTwo" };</script>`;
const api = "https://megacloud.blog/embed-2/v3/e-1/getSources?id=AbC123&_k=tokenPartOnetokenPartTwo";
const js = "var z=1,a=0x3,b=0x4,c=0xa,d=0x2;switch(x){case 0x0:p=a,q=b;break;case 0x1:p=c,q=d;break;}";
const tracks = [
  { file: "https://cdn.tld/en.vtt", label: "English", kind: "captions" },
  { file: "https://cdn.tld/thumbs.vtt", kind: "thumbnails" },
];

const run = async (requests: RecordedRequest[]) =>
  replay(await loadExtension("extractors/megacloud"), readManifest("extractors/megacloud"), inlineCase("extractor", { url: embed, label: "Megacloud" }, requests));
const req = (url: string, text: string): RecordedRequest => ({ method: "GET", url, status: 200, headers: {}, text });

test("extractors/megacloud splices the key out of the ciphertext and decrypts", async () => {
  const sources = hide(opensslEncrypt("abcdef", JSON.stringify([{ file: "https://cdn.tld/v/master.m3u8", type: "hls" }])), "abcdef", [[3, 4], [10, 2]]);
  const expected = [
    {
      url: "https://cdn.tld/v/master.m3u8",
      kind: "hls",
      label: "Megacloud",
      headers: { Referer: "https://megacloud.blog/" },
      subtitles: [{ url: "https://cdn.tld/en.vtt", format: "vtt", label: "English", lang: "en" }],
    },
  ];
  assert.deepEqual(
    await run([req(embed, page), req(api, JSON.stringify({ sources, tracks })), req("https://megacloud.blog/js/player/a/prod/e1-player.min.js", js)]),
    expected,
  );
});

test("extractors/megacloud passes plain sources through", async () => {
  const got = await run([req(embed, page), req(api, JSON.stringify({ sources: [{ file: "https://cdn.tld/v/master.m3u8" }], tracks: [] }))]);
  assert.deepEqual(got, [{ url: "https://cdn.tld/v/master.m3u8", kind: "hls", label: "Megacloud", headers: { Referer: "https://megacloud.blog/" } }]);
});

test("extractors/megacloud reports empty or non-list sources as not found", async () => {
  for (const sources of [[], { file: "https://cdn.tld/v/master.m3u8" }, [null, { file: 1 }]]) {
    assert.deepEqual(await run([req(embed, page), req(api, JSON.stringify({ sources, tracks: {} }))]), { error: "notFound" });
  }
});

test("extractors/megacloud maps a decrypt that yields no JSON list to a parse error", async () => {
  const sources = hide(opensslEncrypt("abcdef", "not json"), "abcdef", [[3, 4], [10, 2]]);
  assert.deepEqual(
    await run([req(embed, page), req(api, JSON.stringify({ sources })), req("https://megacloud.blog/js/player/a/prod/e1-player.min.js", js)]),
    { error: "parse" },
  );
});
