import type { MediaAssetSummary, MediaType } from "@maximoai/media-sdk";

export type ByokSource = "unsplash" | "pexels" | "pixabay" | "coverr";

export const BYOK_SOURCES = new Set<string>(["unsplash", "pexels", "pixabay", "coverr"]);

export interface ByokSearchResult {
  source: ByokSource;
  items: MediaAssetSummary[];
  terms_url: string;
  notice: string;
}

/**
 * Bring-Your-Own-Key (BYOK) client-side connectors.
 * Requests go strictly from the user's machine directly to Unsplash, Pexels, Pixabay,
 * or Coverr using the user's own API key. Nothing is ever proxied through or stored on
 * Maximo Media servers.
 */
export async function searchByok(opts: {
  source: ByokSource;
  query: string;
  type?: MediaType;
  limit?: number;
  fetchImpl?: typeof globalThis.fetch;
}): Promise<ByokSearchResult> {
  const f = opts.fetchImpl ?? globalThis.fetch;
  const limit = Math.min(30, Math.max(1, opts.limit ?? 12));
  const q = opts.query.trim();

  if (opts.source === "unsplash") {
    const key = process.env.UNSPLASH_ACCESS_KEY?.trim();
    if (!key) throw new Error("UNSPLASH_ACCESS_KEY is required for --source unsplash (BYOK client-side connector).");
    const url = `https://api.unsplash.com/search/photos?query=${encodeURIComponent(q || "nature")}&per_page=${limit}`;
    const res = await f(url, { headers: { Authorization: `Client-ID ${key}`, "Accept-Version": "v1" } });
    if (!res.ok) throw new Error(`Unsplash API returned HTTP ${res.status}`);
    const data = (await res.json()) as {
      results?: Array<{
        id: string;
        alt_description?: string;
        description?: string;
        width?: number;
        height?: number;
        links?: { html?: string; download_location?: string };
        urls?: { regular?: string; small?: string };
        user?: { name?: string; links?: { html?: string } };
      }>;
    };
    const items: MediaAssetSummary[] = (data.results ?? []).map((p) => {
      const creator = p.user?.name || "Unsplash Photographer";
      const pageUrl = p.links?.html || `https://unsplash.com/photos/${p.id}`;
      return {
        id: `unsplash:${p.id}`,
        type: "image",
        title: (p.alt_description || p.description || `Unsplash photo ${p.id}`).slice(0, 200),
        url: pageUrl,
        source: { id: "unsplash", name: "Unsplash (BYOK)", url: pageUrl },
        creator: { name: creator, url: p.user?.links?.html || "https://unsplash.com" },
        licence: {
          code: "unsplash-license",
          label: "Unsplash License",
          url: "https://unsplash.com/license",
          credit_required: true,
          share_alike: false,
        },
        credit_text: `Photo by ${creator} on Unsplash (${pageUrl})`,
        ai_generated: false,
        width: p.width ?? null,
        height: p.height ?? null,
        duration_s: null,
        bpm: null,
        preview_url: p.urls?.regular ?? null,
        thumbnail_url: p.urls?.small ?? null,
      };
    });
    return {
      source: "unsplash",
      items,
      terms_url: "https://unsplash.com/license",
      notice: "Direct client-side BYOK request to Unsplash. Hotlink Unsplash CDN URLs and trigger download_location per Unsplash API guidelines.",
    };
  }

  if (opts.source === "pexels") {
    const key = process.env.PEXELS_API_KEY?.trim();
    if (!key) throw new Error("PEXELS_API_KEY is required for --source pexels (BYOK client-side connector).");
    const isVideo = opts.type === "video";
    const url = isVideo
      ? `https://api.pexels.com/videos/search?query=${encodeURIComponent(q || "nature")}&per_page=${limit}`
      : `https://api.pexels.com/v1/search?query=${encodeURIComponent(q || "nature")}&per_page=${limit}`;
    const res = await f(url, { headers: { Authorization: key } });
    if (!res.ok) throw new Error(`Pexels API returned HTTP ${res.status}`);
    const data = (await res.json()) as {
      photos?: Array<{ id: number; alt?: string; url?: string; width?: number; height?: number; photographer?: string; photographer_url?: string; src?: { large?: string; medium?: string } }>;
      videos?: Array<{ id: number; url?: string; width?: number; height?: number; duration?: number; image?: string; user?: { name?: string; url?: string }; video_files?: Array<{ link?: string }> }>;
    };
    const items: MediaAssetSummary[] = isVideo
      ? (data.videos ?? []).map((v) => ({
          id: `pexels:video:${v.id}`,
          type: "video",
          title: `Pexels video ${v.id}`,
          url: v.url || `https://www.pexels.com/video/${v.id}/`,
          source: { id: "pexels", name: "Pexels (BYOK)", url: v.url || "https://www.pexels.com" },
          creator: { name: v.user?.name || "Pexels Creator", url: v.user?.url || "https://www.pexels.com" },
          licence: { code: "pexels-license", label: "Pexels License", url: "https://www.pexels.com/license/", credit_required: true, share_alike: false },
          credit_text: `Video by ${v.user?.name || "Pexels Creator"} on Pexels`,
          ai_generated: false,
          width: v.width ?? null,
          height: v.height ?? null,
          duration_s: v.duration ?? null,
          bpm: null,
          preview_url: v.video_files?.[0]?.link ?? null,
          thumbnail_url: v.image ?? null,
        }))
      : (data.photos ?? []).map((p) => ({
          id: `pexels:photo:${p.id}`,
          type: "image",
          title: (p.alt || `Pexels photo ${p.id}`).slice(0, 200),
          url: p.url || `https://www.pexels.com/photo/${p.id}/`,
          source: { id: "pexels", name: "Pexels (BYOK)", url: p.url || "https://www.pexels.com" },
          creator: { name: p.photographer || "Pexels Photographer", url: p.photographer_url || "https://www.pexels.com" },
          licence: { code: "pexels-license", label: "Pexels License", url: "https://www.pexels.com/license/", credit_required: true, share_alike: false },
          credit_text: `Photo by ${p.photographer || "Pexels Photographer"} on Pexels`,
          ai_generated: false,
          width: p.width ?? null,
          height: p.height ?? null,
          duration_s: null,
          bpm: null,
          preview_url: p.src?.large ?? null,
          thumbnail_url: p.src?.medium ?? null,
        }));
    return {
      source: "pexels",
      items,
      terms_url: "https://www.pexels.com/license/",
      notice: "Direct client-side BYOK request to Pexels. Credit Pexels and the photographer per Pexels API terms.",
    };
  }

  if (opts.source === "pixabay") {
    const key = process.env.PIXABAY_API_KEY?.trim();
    if (!key) throw new Error("PIXABAY_API_KEY is required for --source pixabay (BYOK client-side connector).");
    const isVideo = opts.type === "video";
    const endpoint = isVideo ? "https://pixabay.com/api/videos/" : "https://pixabay.com/api/";
    const url = `${endpoint}?key=${encodeURIComponent(key)}&q=${encodeURIComponent(q || "nature")}&per_page=${Math.max(3, limit)}&safesearch=true`;
    const res = await f(url);
    if (!res.ok) throw new Error(`Pixabay API returned HTTP ${res.status}`);
    const data = (await res.json()) as {
      hits?: Array<{
        id: number;
        tags?: string;
        pageURL?: string;
        user?: string;
        imageWidth?: number;
        imageHeight?: number;
        webformatURL?: string;
        previewURL?: string;
        duration?: number;
        videos?: { medium?: { url?: string; width?: number; height?: number } };
      }>;
    };
    const items: MediaAssetSummary[] = (data.hits ?? []).map((h) => ({
      id: `pixabay:${isVideo ? "video" : "image"}:${h.id}`,
      type: isVideo ? "video" : "image",
      title: (h.tags || `Pixabay ${h.id}`).slice(0, 200),
      url: h.pageURL || "https://pixabay.com/",
      source: { id: "pixabay", name: "Pixabay (BYOK)", url: h.pageURL || "https://pixabay.com/" },
      creator: { name: h.user || "Pixabay Contributor", url: "https://pixabay.com/" },
      licence: { code: "pixabay-license", label: "Pixabay Content License", url: "https://pixabay.com/service/license-summary/", credit_required: false, share_alike: false },
      credit_text: `${isVideo ? "Video" : "Image"} by ${h.user || "Pixabay Contributor"} via Pixabay`,
      ai_generated: false,
      width: (isVideo ? h.videos?.medium?.width : h.imageWidth) ?? null,
      height: (isVideo ? h.videos?.medium?.height : h.imageHeight) ?? null,
      duration_s: h.duration ?? null,
      bpm: null,
      preview_url: (isVideo ? h.videos?.medium?.url : h.webformatURL) ?? null,
      thumbnail_url: h.previewURL ?? null,
    }));
    return {
      source: "pixabay",
      items,
      terms_url: "https://pixabay.com/service/license-summary/",
      notice: "Direct client-side BYOK request to Pixabay. Respect Pixabay API caching rules and do not hotlink permanently.",
    };
  }

  // Coverr BYOK video connector
  const key = process.env.COVERR_API_KEY?.trim();
  if (!key) throw new Error("COVERR_API_KEY is required for --source coverr (BYOK client-side connector).");
  const url = `https://api.coverr.co/videos?api_key=${encodeURIComponent(key)}&query=${encodeURIComponent(q || "city")}&page_size=${limit}`;
  const res = await f(url);
  if (!res.ok) throw new Error(`Coverr API returned HTTP ${res.status}`);
  const data = (await res.json()) as {
    hits?: Array<{
      id: string;
      title?: string;
      duration?: number;
      thumbnail?: string;
      urls?: { mp4?: string; mp4_preview?: string };
    }>;
  };
  const items: MediaAssetSummary[] = (data.hits ?? []).map((v) => ({
    id: `coverr:${v.id}`,
    type: "video",
    title: (v.title || `Coverr clip ${v.id}`).slice(0, 200),
    url: `https://coverr.co/videos/${v.id}`,
    source: { id: "coverr", name: "Coverr (BYOK)", url: `https://coverr.co/videos/${v.id}` },
    creator: { name: "Coverr", url: "https://coverr.co/" },
    licence: { code: "coverr-license", label: "Coverr License", url: "https://coverr.co/license", credit_required: false, share_alike: false },
    credit_text: `Video via Coverr (https://coverr.co/videos/${v.id})`,
    ai_generated: false,
    width: 1920,
    height: 1080,
    duration_s: v.duration ?? null,
    bpm: null,
    preview_url: v.urls?.mp4_preview || v.urls?.mp4 || null,
    thumbnail_url: v.thumbnail ?? null,
  }));
  return {
    source: "coverr",
    items,
    terms_url: "https://coverr.co/license",
    notice: "Direct client-side BYOK request to Coverr per Coverr API terms.",
  };
}
