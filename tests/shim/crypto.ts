import type { AesOpts, Enc, Flow } from "@flow-ext/types";
import { type CipherGCM, createCipheriv, createDecipheriv, createHash, createHmac, type DecipherGCM, generateKeyPairSync, type KeyObject, sign } from "node:crypto";
import { byse, pow, rc4, secretbox } from "./twins.ts";

const buf = (s: string, e: Enc = "utf8") => Buffer.from(e === "base64" || e === "base64url" ? s.replace(/-/g, "+").replace(/_/g, "/") : s, e === "base64url" ? "base64" : e);
const out = (b: Buffer, e: Enc) => b.toString(e);
const algo = (mode: AesOpts["mode"], keyLen: number) => `aes-${keyLen * 8}-${mode}`;

// EVP_BytesToKey(MD5, 1 round) → 32-byte key + 16-byte IV, as OpenSSL's "Salted__" format uses.
export function evp(pass: Buffer, salt: Buffer): { key: Buffer; iv: Buffer } {
  let d = Buffer.alloc(0);
  let all = Buffer.alloc(0);
  while (all.length < 48) {
    d = createHash("md5").update(Buffer.concat([d, pass, salt])).digest();
    all = Buffer.concat([all, d]);
  }
  return { key: all.subarray(0, 32), iv: all.subarray(32, 48) };
}

const aesDecrypt: Flow["crypto"]["aesDecrypt"] = (o) => {
  let data = buf(o.data, o.inputEncoding ?? "base64");
  let key: Buffer;
  let iv: Buffer | null;
  if (o.kdf) {
    let salt = o.kdf.evpMd5.salt === undefined ? undefined : buf(o.kdf.evpMd5.salt, "hex");
    if (!salt) {
      if (data.subarray(0, 8).toString("latin1") !== "Salted__") throw new Error("crypto: missing Salted__ header");
      salt = data.subarray(8, 16);
      data = data.subarray(16);
    }
    ({ key, iv } = evp(Buffer.from(o.kdf.evpMd5.pass, "utf8"), salt));
  } else {
    key = buf(o.key, o.keyEncoding);
    iv = o.iv === undefined ? null : buf(o.iv, o.ivEncoding);
  }
  if (o.mode === "ecb") iv = null;
  const d = createDecipheriv(algo(o.mode, key.length), key, iv);
  if (o.mode === "gcm") {
    const g = d as DecipherGCM;
    g.setAuthTag(o.tag ? buf(o.tag, o.inputEncoding ?? "base64") : data.subarray(-16));
    if (!o.tag) data = data.subarray(0, -16);
    if (o.aad) g.setAAD(buf(o.aad));
  }
  return out(Buffer.concat([d.update(data), d.final()]), o.outputEncoding ?? "utf8");
};

const aesEncrypt: Flow["crypto"]["aesEncrypt"] = (o) => {
  const key = buf(o.key, o.keyEncoding);
  const c = createCipheriv(algo(o.mode, key.length), key, o.mode === "ecb" || o.iv === undefined ? null : buf(o.iv, o.ivEncoding));
  if (o.mode === "gcm" && o.aad) (c as CipherGCM).setAAD(buf(o.aad));
  const body = Buffer.concat([c.update(buf(o.data, o.inputEncoding ?? "utf8")), c.final()]);
  const tag = o.mode === "gcm" ? (c as CipherGCM).getAuthTag() : Buffer.alloc(0);
  return out(Buffer.concat([body, tag]), o.outputEncoding ?? "base64");
};

const hash = (name: string) => (s: string, o: { inputEncoding?: Enc; outputEncoding?: Enc } = {}) =>
  out(createHash(name).update(buf(s, o.inputEncoding)).digest(), o.outputEncoding ?? "hex");

const ecKeys = new Map<string, KeyObject>();
// Real-random ECDSA outputs; the recorder marks requests carrying them `matchBody: false`.
export const randomOutputs = new Set<string>();

export const crypto = {
  aesDecrypt,
  aesEncrypt,
  md5: hash("md5"),
  sha256: hash("sha256"),
  hmacSha256: (key: string, s: string, o: { keyEncoding?: Enc; inputEncoding?: Enc; outputEncoding?: Enc } = {}) =>
    out(createHmac("sha256", buf(key, o.keyEncoding)).update(buf(s, o.inputEncoding)).digest(), o.outputEncoding ?? "hex"),
  rc4: (o: { key: string; data: string; keyEncoding?: Enc; inputEncoding?: Enc; outputEncoding?: Enc }) =>
    out(rc4(buf(o.key, o.keyEncoding), buf(o.data, o.inputEncoding)), o.outputEncoding ?? "base64"),
  secretbox: (o: { key: string; nonce: string; data: string; keyEncoding?: Enc; nonceEncoding?: Enc; inputEncoding?: Enc; outputEncoding?: Enc }) =>
    out(secretbox(buf(o.key, o.keyEncoding), buf(o.nonce, o.nonceEncoding), buf(o.data, o.inputEncoding)), o.outputEncoding ?? "base64"),
  ecdsaP256: {
    generate: () => {
      const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
      const handle = `ec${ecKeys.size + 1}`;
      ecKeys.set(handle, privateKey);
      const { x, y } = publicKey.export({ format: "jwk" });
      randomOutputs.add(x!);
      return { privateKey: handle, jwk: { kty: "EC" as const, crv: "P-256" as const, x: x!, y: y! } };
    },
    sign: (handle: string, data: string, o: { inputEncoding?: Enc } = {}) => {
      const key = ecKeys.get(handle);
      if (!key) throw new Error("crypto: unknown ECDSA key handle");
      const sig = sign("sha256", buf(data, o.inputEncoding), { key, dsaEncoding: "ieee-p1363" }).toString("base64url");
      randomOutputs.add(sig);
      return sig;
    },
  },
  byse: (data: string, o: { inputEncoding?: Enc; outputEncoding?: Enc } = {}) => out(byse(buf(data, o.inputEncoding ?? "latin1")), o.outputEncoding ?? "hex"),
  pow,
};
