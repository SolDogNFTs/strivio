import { parseJson } from "./json.ts";

// Inertia.js pages embed their props as JSON in #app[data-page].
export const pageProps = <T>(html: string, what: string): T | undefined =>
  parseJson<{ props?: T }>(flow.html.select(html, "#app", { attr: "data-page" })[0] ?? "", what).props;
