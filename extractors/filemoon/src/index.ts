// Ported from Streamflix FilemoonExtractor.kt (Apache-2.0); see NOTICE.
import type { Extractor } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { list, num, parseJson } from "../../../lib/json.ts";
import { HEX, randomString } from "../../../lib/random.ts";
import { toStream } from "../../../lib/streams.ts";

type Playback = { iv: string; payload: string; key_parts?: string[]; version?: string };

const json = async <T>(url: string, headers: Record<string, string>, body?: unknown): Promise<T> => {
  const res = await get(url, body === undefined ? { headers } : { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return parseJson<T>(res.text, `filemoon ${new URL(url).pathname}`);
};

// The AES-GCM key is two of 30 parts; `version` picks which (v and 31−v).
function decrypt(p: Playback): string {
  const parts = p.key_parts ?? [];
  const v = Number(p.version);
  const [a, b] = v >= 1 && v <= 20 && parts.length >= 30 ? [parts[v - 1], parts[30 - v]] : parts;
  if (!a || !b) throw flow.error.parse("filemoon key parts");
  const key = flow.base64.decode(a, { outputEncoding: "hex" }) + flow.base64.decode(b, { outputEncoding: "hex" });
  return flow.crypto.aesDecrypt({
    mode: "gcm",
    key,
    keyEncoding: "hex",
    iv: flow.base64.decode(p.iv, { outputEncoding: "hex" }),
    ivEncoding: "hex",
    data: p.payload,
    inputEncoding: "base64url",
  });
}

export default {
  async extract(src) {
    const m = /^(https?:\/\/[^/]+)\/(e|d)\/([a-zA-Z0-9]+)/.exec(src.url);
    if (!m) throw flow.error.notFound();
    const [, origin, type, id] = m;
    const api = `${origin}/api/videos/${id}/${type === "e" ? "embed/" : ""}`;
    const first = { Referer: src.url, Origin: origin, Accept: "application/json, text/plain, */*" };
    const details = await json<{ embed_frame_url?: string }>(`${api}details`, first);
    const frame = details.embed_frame_url;
    if (!frame) throw flow.error.notFound();
    if (!URL.canParse(frame) || new URL(frame).protocol !== "https:") throw flow.error.parse("filemoon embed_frame_url");
    const play = new URL(frame).origin;
    const settings = await json<{ captcha_required?: boolean }>(`${api}settings`, first).catch(() => ({ captcha_required: false }));
    const challenge = await json<{ challenge_id?: string; nonce?: string }>(`${play}/api/videos/access/challenge`, { Referer: frame, Origin: play }, {});
    if (!challenge.challenge_id || !challenge.nonce) throw flow.error.parse("filemoon challenge");

    const viewer = randomString(32, HEX);
    const device = randomString(32, HEX);
    const { privateKey, jwk } = flow.crypto.ecdsaP256.generate();
    const attest = await json<{ token?: string; viewer_id?: string; device_id?: string; confidence?: number }>(
      `${play}/api/videos/access/attest`,
      { Referer: frame, Origin: play },
      {
        viewer_id: viewer,
        device_id: device,
        challenge_id: challenge.challenge_id,
        nonce: challenge.nonce,
        signature: flow.crypto.ecdsaP256.sign(privateKey, challenge.nonce),
        public_key: { crv: "P-256", ext: true, key_ops: ["verify"], kty: "EC", x: jwk.x, y: jwk.y },
        client: {
          user_agent: flow.userAgent, architecture: "x86", bitness: "64", platform: "Windows", platform_version: "10.0.0",
          pixel_ratio: 1, screen_width: 1920, screen_height: 1080, languages: ["en-US"],
        },
        storage: { cookie: viewer, local_storage: viewer, indexed_db: `${viewer}:${device}`, cache_storage: `${viewer}:${device}` },
        attributes: { entropy: "high" },
      },
    );
    if (!attest.token || attest.confidence === undefined) throw flow.error.blocked("filemoon attest");
    const fingerprint = { token: attest.token, viewer_id: attest.viewer_id ?? viewer, device_id: attest.device_id ?? device, confidence: attest.confidence };
    const headers: Record<string, string> = { Referer: frame, Origin: play, "X-Embed-Parent": src.url };

    if (settings.captcha_required) {
      const cap = await json<{ pow_nonce?: string; pow_difficulty?: number; pow_token?: string }>(`${play}/api/videos/${id}/embed/captcha`, headers, { fingerprint });
      if (!cap.pow_nonce || !cap.pow_token) throw flow.error.blocked("filemoon captcha");
      // The site labels this "sha256-leading-zero-bits", but its solver uses the byse hash.
      const solution = flow.crypto.pow({ algo: "byse", prefix: `${cap.pow_nonce}:`, target: { leadingZeroBits: cap.pow_difficulty ?? 16 }, max: 5_000_000 });
      if (solution === null) throw flow.error.blocked("filemoon pow");
      const verified = await json<{ token?: string }>(`${play}/api/videos/${id}/embed/captcha/verify`, headers, { pow_token: cap.pow_token, solution: String(solution), fingerprint });
      if (!verified.token) throw flow.error.blocked("filemoon captcha verify");
      headers["X-Captcha-Token"] = verified.token;
    }

    const res = await json<{ playback?: Playback }>(`${play}/api/videos/${id}/embed/playback`, headers, { fingerprint });
    if (!res.playback) throw flow.error.notFound();
    type Sources = { sources?: Array<{ url?: unknown; height?: unknown; size_bytes?: unknown }> };
    const sources = list(parseJson<Sources>(decrypt(res.playback), "filemoon playback").sources);
    const streams = sources.flatMap((s) =>
      typeof s.url === "string" && s.url ? [toStream(s.url, { label: src.label, headers: { Referer: frame, Origin: play }, height: num(s.height), sizeBytes: num(s.size_bytes) })] : [],
    );
    if (!streams.length) throw flow.error.notFound();
    return streams;
  },
} satisfies Extractor;
