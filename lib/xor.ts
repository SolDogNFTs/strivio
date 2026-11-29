// base64 → bytes XORed with a repeating string key (low byte of each key char).
export function xorBase64(data: string, key: string): string {
  return [...flow.base64.decode(data, { outputEncoding: "latin1" })]
    .map((c, i) => String.fromCharCode(c.charCodeAt(0) ^ (key.charCodeAt(i % key.length) & 0xff)))
    .join("");
}
