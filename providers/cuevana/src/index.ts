// Ported from Streamflix CuevanaEuProvider.kt (Apache-2.0); see NOTICE.
import type { Provider, Source } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { fulfilled } from "../../../lib/media.ts";
import { webUrl } from "../../../lib/sources.ts";
import { type Embed, embedSource, findPostId, type Post } from "../../../lib/wpapi.ts";

async function api<T>(base: string, path: string, params: Record<string, string>): Promise<T | undefined> {
  const body = parseJson<{ error?: boolean; data?: T }>((await get(`${base}/wp-api/v1/${path}?${new URLSearchParams(params)}`)).text, `cuevana ${path}`);
  return body.error ? undefined : body.data;
}

export default {
  async resolve(media) {
    const base = flow.config("base_url")!;
    const id = await findPostId(
      media,
      async (q) => (await api<{ posts: Post[] }>(base, "search", { q, page: "1", postType: "any", postsPerPage: "24" }))?.posts ?? [],
      async (show) => (await api<{ posts: Post[] }>(base, "single/episodes/list", { _id: String(show), season: String(media.season), page: "1", postsPerPage: "100" }))?.posts ?? [],
    );
    if (id === undefined) throw flow.error.notFound();
    const embeds = (await api<{ embeds: Embed[] }>(base, "player", { postId: String(id), demo: "0" }))?.embeds ?? [];
    // player.php wraps the real embed in an iframe.
    const players = embeds.flatMap((e) => (webUrl(e?.url)?.startsWith("https://") ? [e] : []));
    const found = await fulfilled(players.map(async (e) => ({ e, url: webUrl(/<iframe[^>]+src="([^"]+)"/i.exec((await get(e.url)).text)?.[1]) })));
    return found.flatMap(({ e, url }): Source[] => (url ? [embedSource({ ...e, server: new URL(e.url).searchParams.get("server") ?? e.server }, url, base)] : []));
  },
} satisfies Provider;
