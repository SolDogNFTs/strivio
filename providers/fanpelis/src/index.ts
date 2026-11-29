// Ported from Streamflix FanpelisProvider.kt (Apache-2.0); see NOTICE.
import type { Provider } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { type Embed, embedSource, findPostId, type Post } from "../../../lib/wpapi.ts";

async function api<T>(base: string, path: string, params: Record<string, string>): Promise<T | undefined> {
  const body = parseJson<{ error?: boolean; data?: T }>((await get(`${base}/api/rest/${path}?${new URLSearchParams(params)}`)).text, `fanpelis ${path}`);
  return body.error ? undefined : body.data;
}

export default {
  async resolve(media) {
    const base = flow.config("base_url")!;
    const id = await findPostId(
      media,
      async (query) => (await api<{ posts: Post[] }>(base, "search", { query, page: "1", post_type: "movies,tvshows,animes", posts_per_page: "16" }))?.posts ?? [],
      async (show) => (await api<Post[]>(base, "episodes", { post_id: String(show) })) ?? [],
    );
    if (id === undefined) throw flow.error.notFound();
    const embeds = (await api<{ embeds: Embed[] }>(base, "player", { post_id: String(id), _any: "1" }))?.embeds ?? [];
    return embeds.filter((e) => e.url?.startsWith("http")).map((e) => embedSource(e, e.url, base));
  },
} satisfies Provider;
