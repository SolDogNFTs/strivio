// BCP-47 code → English name, native names and ISO 639-2 codes, as sites label tracks and servers.
const NAMES: Record<string, string> = {
  en: "english eng", es: "spanish español castellano spa", "es-419": "latino", fr: "french français fre fra",
  de: "german deutsch ger deu", it: "italian italiano ita", pt: "portuguese português por", "pt-BR": "brazilian brasileiro",
  ru: "russian русский rus", ar: "arabic العربية ara", zh: "chinese 中文 chi zho", ja: "japanese 日本語 jpn",
  ko: "korean 한국어 kor", nl: "dutch nederlands dut nld", pl: "polish polski pol", tr: "turkish türkçe tur",
  ro: "romanian română rum ron", el: "greek ελληνικά gre ell", hi: "hindi हिन्दी हिंदी hin", bn: "bengali বাংলা ben",
  ur: "urdu اردو urd", fa: "persian farsi فارسی fas", he: "hebrew עברית heb", uk: "ukrainian українська ukr",
  cs: "czech čeština cze ces", sk: "slovak slovenčina slo slk", sl: "slovenian slovene slovenščina slv",
  hr: "croatian hrvatski hrv", sr: "serbian srpski српски srp", bg: "bulgarian български bul", mk: "macedonian македонски mac mkd",
  hu: "hungarian magyar hun", fi: "finnish suomi fin", sv: "swedish svenska swe", da: "danish dansk dan",
  nb: "norwegian norsk nob nor", is: "icelandic íslenska ice isl", et: "estonian eesti est", lv: "latvian latviešu lav",
  lt: "lithuanian lietuvių lit", ca: "catalan català cat", id: "indonesian indonesia ind", ms: "malay melayu msa",
  fil: "filipino tagalog fil tgl", th: "thai ไทย tha", vi: "vietnamese tiếng việt vie", ta: "tamil தமிழ் tam", te: "telugu తెలుగు tel",
};

// Drops accents and vowel signs, so "Español", "اَلْعَرَبِيَّةُ" and "हिन्दी" match their plain forms.
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const words = (s: string) => fold(s).split(/[^\p{L}]+/u).filter(Boolean);
const BY_WORD = new Map(Object.entries(NAMES).flatMap(([code, names]) => words(names).map((w) => [w, code] as const)));

// A language label ("Croatian", "Русский", "eng", "pt-BR", "Portuguese (Brazil)") → BCP-47 code.
export function langCode(label: string): string | undefined {
  const tag = /^([a-z]{2,3})(?:[-_]([a-z]{2}|\d{3}))?$/i.exec(label.trim());
  const base = tag && (tag[1].length === 2 ? (tag[1].toLowerCase() in NAMES ? tag[1].toLowerCase() : undefined) : BY_WORD.get(fold(tag[1])));
  if (base) return tag[2] ? `${base}-${tag[2].length === 2 ? tag[2].toUpperCase() : tag[2]}` : base;
  const ws = words(label);
  if (ws.some((w) => w === "brazil" || w === "brasil")) return "pt-BR";
  if (ws.includes("latino") || (ws.includes("spanish") && ws.includes("latin"))) return "es-419";
  return ws.map((w) => BY_WORD.get(w)).find(Boolean);
}
