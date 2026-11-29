// Ported from Streamflix Altadefinizione01Provider.kt (Apache-2.0); see NOTICE.
import type { Provider } from "@flow-ext/types";

// The site now only embeds the vidxgo player keyed by IMDb id, so the embed URL is built directly.
export default {
  async resolve(media) {
    const id = /^tt(\d+)$/.exec(media.imdb ?? "")?.[1];
    if (!id) throw flow.error.notFound();
    const player = flow.config("player_url")!;
    const url = media.kind === "movie" ? `${player}/${id}` : `${player}/t/${id}/${media.season}/${media.episode}`;
    return [{ url, label: "Altadefinizione01", headers: { Referer: `${flow.config("base_url")}/` }, audioLangs: ["it"] }];
  },
} satisfies Provider;
