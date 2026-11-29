// Dean Edwards P.A.C.K.E.R., decoded as a string transform. The packed code is never executed.
const BLOB = /\}\s*\(\s*(['"])((?:\\.|(?!\1).)*)\1\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(['"])((?:\\.|(?!\5).)*)\5\.split\(\s*['"]\|['"]\s*\)/gs;
const DIGITS = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

const fromBase = (w: string, radix: number) =>
  [...w].reduce((n, ch) => {
    const d = DIGITS.indexOf(ch);
    return d < 0 || d >= radix ? NaN : n * radix + d;
  }, 0);

export function unpack(text: string): string {
  return [...text.matchAll(BLOB)]
    .map(([, , p, a, , , k]) => {
      const radix = Number(a);
      const words = k.split("|");
      return p.replace(/\\(['"\\])/g, "$1").replace(/\b\w+\b/g, (w) => words[fromBase(w, radix)] || w);
    })
    .join("\n");
}
