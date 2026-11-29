// Test-only TS twins of host algorithms (G15, G19, G20, G22). Never bundled into an extension.
import { createHash } from "node:crypto";

export function rc4(key: Buffer, data: Buffer): Buffer {
  const s = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 0, j = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
  }
  const out = Buffer.alloc(data.length);
  for (let n = 0, i = 0, j = 0; n < data.length; n++) {
    i = (i + 1) & 255;
    j = (j + s[i]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
    out[n] = data[n] ^ s[(s[i] + s[j]) & 255];
  }
  return out;
}

const rotl = (x: number, n: number) => ((x << n) | (x >>> (32 - n))) >>> 0;
const u32le = (b: Buffer, i: number) => b.readUInt32LE(i);
const SIGMA = [0x61707865, 0x3320646e, 0x79622d32, 0x6b206574];

function salsaCore(key: Buffer, input: Buffer, rounds: boolean): number[] {
  const x = [SIGMA[0], u32le(key, 0), u32le(key, 4), u32le(key, 8), u32le(key, 12), SIGMA[1], u32le(input, 0), u32le(input, 4),
    u32le(input, 8), u32le(input, 12), SIGMA[2], u32le(key, 16), u32le(key, 20), u32le(key, 24), u32le(key, 28), SIGMA[3]];
  const z = [...x];
  const qr = (a: number, b: number, c: number, d: number) => {
    z[b] ^= rotl((z[a] + z[d]) >>> 0, 7);
    z[c] ^= rotl((z[b] + z[a]) >>> 0, 9);
    z[d] ^= rotl((z[c] + z[b]) >>> 0, 13);
    z[a] ^= rotl((z[d] + z[c]) >>> 0, 18);
  };
  for (let i = 0; i < 10; i++) {
    qr(0, 4, 8, 12); qr(5, 9, 13, 1); qr(10, 14, 2, 6); qr(15, 3, 7, 11);
    qr(0, 1, 2, 3); qr(5, 6, 7, 4); qr(10, 11, 8, 9); qr(15, 12, 13, 14);
  }
  // HSalsa20 returns words 0,5,10,15,6..9 of the rounds output; Salsa20 adds the input back.
  return rounds ? [0, 5, 10, 15, 6, 7, 8, 9].map((i) => z[i] >>> 0) : z.map((v, i) => (v + x[i]) >>> 0);
}

function xsalsaStream(key: Buffer, nonce: Buffer, len: number): Buffer {
  const sub = Buffer.alloc(32);
  salsaCore(key, nonce.subarray(0, 16), true).forEach((w, i) => sub.writeUInt32LE(w, i * 4));
  const out = Buffer.alloc(len);
  const block = Buffer.alloc(16);
  nonce.copy(block, 0, 16, 24);
  for (let off = 0, ctr = 0n; off < len; off += 64, ctr++) {
    block.writeBigUInt64LE(ctr, 8);
    const words = salsaCore(sub, block, false);
    const b = Buffer.alloc(64);
    words.forEach((w, i) => b.writeUInt32LE(w, i * 4));
    b.copy(out, off, 0, Math.min(64, len - off));
  }
  return out;
}

function poly1305(key: Buffer, msg: Buffer): Buffer {
  const le = (b: Buffer) => BigInt(`0x${Buffer.from(b).reverse().toString("hex") || "0"}`);
  const p = (1n << 130n) - 5n;
  const r = le(key.subarray(0, 16)) & 0x0ffffffc0ffffffc0ffffffc0fffffffn;
  let acc = 0n;
  for (let i = 0; i < msg.length; i += 16) {
    const chunk = Buffer.concat([msg.subarray(i, i + 16), Buffer.from([1])]);
    acc = ((acc + le(chunk)) * r) % p;
  }
  acc = (acc + le(key.subarray(16, 32))) & ((1n << 128n) - 1n);
  return Buffer.from(acc.toString(16).padStart(32, "0"), "hex").reverse();
}

// XSalsa20-Poly1305 as NaCl crypto_secretbox: returns tag16 ‖ ct.
export function secretbox(key: Buffer, nonce: Buffer, msg: Buffer): Buffer {
  const stream = xsalsaStream(key, nonce, 32 + msg.length);
  const ct = Buffer.from(msg.map((b, i) => b ^ stream[32 + i]));
  return Buffer.concat([poly1305(stream.subarray(0, 32), ct), ct]);
}

function ye(e: Uint32Array): void {
  e[0] += e[1]; e[3] = rotl(e[3] ^ e[0], 16);
  e[2] += e[3]; e[1] = rotl(e[1] ^ e[2], 12);
  e[0] += e[1]; e[3] = rotl(e[3] ^ e[0], 8);
  e[2] += e[3]; e[1] = rotl(e[1] ^ e[2], 7);
}

// Filemoon's hash, spec in host-api-gaps.md G22.
export function byse(data: Buffer): Buffer {
  const e = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a]);
  for (const b of data) {
    e[0] = rotl((e[0] + b) >>> 0, 7);
    ye(e);
  }
  for (let i = 0; i < 8; i++) ye(e);
  const r = new Uint32Array(512);
  for (let i = 0; i < 512; i++) {
    ye(e);
    r[i] = e[0] ^ e[2];
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let s = 0; s < 512; s++) {
      const c = rotl((r[s] + r[r[s] & 511]) >>> 0, 13) ^ Math.imul(r[(s + 1) & 511], 0x9e3779b1);
      r[s] = c;
      e[0] ^= c;
      ye(e);
    }
  }
  const out = Buffer.alloc(32);
  for (let i = 0; i < 8; i++) {
    ye(e);
    let s = e[0];
    for (let c = 0; c < 64; c++) {
      const d = r[i * 64 + c];
      s = (rotl((s + d) >>> 0, 5) ^ Math.imul(d, 0x85ebca77)) >>> 0;
    }
    out.writeUInt32BE((s ^ e[2]) >>> 0, i * 4);
  }
  return out;
}

const leadingZeroBits = (b: Buffer) => {
  let n = 0;
  for (const byte of b) {
    if (byte) return n + Math.clz32(byte) - 24;
    n += 8;
  }
  return n;
};

export function pow(o: { algo: "sha256" | "byse"; prefix: string; target: { leadingZeroBits: number } | { equalsHex: string }; max: number }): number | null {
  for (let n = 0; n <= o.max; n++) {
    const input = o.prefix + n;
    const d = o.algo === "sha256" ? createHash("sha256").update(input, "utf8").digest() : byse(Buffer.from(input, "latin1"));
    if ("equalsHex" in o.target ? d.toString("hex") === o.target.equalsHex.toLowerCase() : leadingZeroBits(d) >= o.target.leadingZeroBits) return n;
  }
  return null;
}
