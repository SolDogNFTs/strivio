import type { Source } from "@flow-ext/types";

// Server labels like "[LAT]", "Castellano", "Subtitulado" → G11 language hints.
const AUDIO: Array<[RegExp, string]> = [
  [/\blat(?:ino)?\b/i, "es-419"],
  [/\b(?:cast(?:ellano)?|español|espanol)\b/i, "es-ES"],
  [/\b(?:english|ingl[eé]s)\b/i, "en"],
];

export function audioHints(label: string): Pick<Source, "audioLangs" | "subLangs"> {
  if (/\bsub(?:titulado|s)?\b|\bvose\b/i.test(label)) return { subLangs: ["es"] };
  const lang = AUDIO.find(([r]) => r.test(label))?.[1];
  return lang ? { audioLangs: [lang] } : {};
}
