import { get } from "./http.ts";

// DataLife Engine site search: the form POST every DLE skin accepts. Returns the result page HTML.
export const dleSearch = async (base: string, story: string): Promise<string> =>
  (await get(`${base}/index.php?do=search`, { method: "POST", body: { do: "search", subaction: "search", story } })).text;
