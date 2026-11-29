import assert from "node:assert/strict";
import { test } from "node:test";
import { inlineCase, loadExtension, readManifest, replay, testExtension } from "./shim/case.ts";

testExtension("extractors/fsvid");

// Vidzy pages carry the client IP in a player hash, so the Vidzy and cipher shapes are pinned inline.
const run = async (url: string, text: string) =>
  replay(await loadExtension("extractors/fsvid"), readManifest("extractors/fsvid"), inlineCase("extractor", { url, label: "Vidzy" }, [{ method: "GET", url, status: 200, headers: {}, text }]));

test("extractors/fsvid reads Vidzy sources and loadTracks subtitles", async () => {
  const fn = "(function(u){try{var i=u.indexOf('://');return location.protocol+'//'+location.host+u.slice(i);}catch(e){return u;}})";
  const page = `<script>player.src({sources: [{src: "https:\\/\\/u1.vidzy.org\\/hls2\\/x\\/master.m3u8?t=a", type: "application/x-mpegURL"}]});
player.loadTracks([{kind: 'subtitles', srclang: 'fre', label: 'French', src: ${fn}('https://vidzy.org/srtproxy/x_fre.vtt?dx=1')}]);</script>`;
  assert.deepEqual(await run("https://vidzy.org/embed-x.html", page), [
    {
      url: "https://u1.vidzy.org/hls2/x/master.m3u8?t=a",
      kind: "hls",
      label: "Vidzy",
      headers: { Referer: "https://vidzy.org/embed-x.html" },
      subtitles: [{ url: "https://vidzy.org/srtproxy/x_fre.vtt?dx=1", format: "vtt", label: "French", lang: "fr" }],
    },
  ]);
});

test("extractors/fsvid deciphers the IIFE source with the page's constants", async () => {
  const media = "https://s1.fsvid.lol/hls2/x/master.m3u8";
  const sum = [..."fsvid.lol"].reduce((h, c) => (h + c.charCodeAt(0)) & 0xff, 0);
  const bc = Math.floor((96 + 56) * 0.4);
  const reversed = [...media].map((c, i) => c.charCodeAt(0) ^ ((0x21 + i * 7 + sum + bc) & 0xff));
  const payload = Buffer.from(reversed.reverse()).toString("base64");
  const page = `<div style="width:calc(1in + 56px)"></div><script>videojs('p',{sources:[{src:(function(s){var r='';for(var i=0;i<b.length;i++){var kk=(0x21 + i * 7 + H + bc)&255;}var w='width:40%';return r;})("${payload}")}]});</script>`;
  assert.deepEqual(await run("https://fsvid.lol/embed-x.html", page), [
    { url: media, kind: "hls", label: "Vidzy", headers: { Referer: "https://fsvid.lol/embed-x.html" } },
  ]);
});
