export type MediaType = "image" | "video" | "music" | "sound" | "voice";
export type CreditFormat = "plain" | "markdown" | "html" | "json" | "end_card";
export type SearchSort = "relevant" | "popular" | "new";
export type Orientation = "landscape" | "portrait" | "square";

export interface AssetLicence {
  code: string;
  label: string;
  url: string;
  credit_required: boolean;
  share_alike: boolean;
}

export interface AssetRendition {
  rendition: string;
  url: string;
  bytes: number;
  mime: string;
  sha256: string;
  width: number | null;
  height: number | null;
}

export interface MediaAssetSummary {
  id: string;
  type: MediaType;
  title: string;
  slug?: string;
  url: string;
  source?: { id: string; name: string; url: string };
  creator?: { name: string | null; url: string | null };
  licence: AssetLicence;
  credit_text: string;
  usage_notes?: string[];
  ai_generated: boolean;
  width: number | null;
  height: number | null;
  orientation?: Orientation | null;
  duration_s: number | null;
  bpm: number | null;
  musical_key?: string | null;
  thumbhash?: string | null;
  colours?: string[];
  preview_url: string | null;
  thumbnail_url: string | null;
  published_at?: string;
  description?: string | null;
  tags?: string[];
  moods?: string[];
  renditions?: AssetRendition[];
}

export interface MediaAssetDetail extends MediaAssetSummary {
  description: string | null;
  caption: string | null;
  alt: string;
  tags: string[];
  moods: string[];
  language: string | null;
  transcript: string | null;
  fps: number | null;
  loudness_lufs: number | null;
  sample_rate: number | null;
  waveform_peaks: number[] | null;
  credits: {
    plain: string;
    markdown: string;
    html: string;
    json: Record<string, unknown>;
    end_card: string;
  };
  renditions: AssetRendition[];
  original_available: boolean;
  status: string;
}

export interface SearchOptions {
  q?: string;
  type?: MediaType;
  licence?: string;
  orientation?: Orientation;
  min_width?: number;
  min_height?: number;
  duration_min?: number;
  duration_max?: number;
  bpm_min?: number;
  bpm_max?: number;
  mood?: string;
  colour?: string;
  source?: string;
  sort?: SearchSort;
  cursor?: string;
  limit?: number;
  fields?: "compact" | "default" | "full";
}

export interface SearchResponse {
  items: MediaAssetSummary[];
  next_cursor: string | null;
  total_estimate: number;
  licence_filter: string;
  query_ms: number;
}

export interface DownloadResponse {
  asset_id: string;
  url: string;
  expires_at: string;
  filename: string;
  bytes: number | null;
  mime: string;
  sha256: string | null;
  rendition: string;
  credit: string;
  licence: {
    code: string;
    url: string;
    credit_required: boolean;
  };
}

export interface CollectionSummary {
  slug: string;
  title: string;
  description: string | null;
  cover_asset_id: string | null;
  item_count: number;
  featured: boolean;
  updated_at?: string;
}

export interface CollectionDetail extends CollectionSummary {
  items: MediaAssetSummary[];
}

export interface CreditsResponse {
  format: CreditFormat;
  count: number;
  credit_required_count: number;
  no_credit_count: number;
  credit_block: string;
  items: Array<{
    id: string;
    title: string;
    licence_code: string;
    credit_required: boolean;
    credit: string;
  }>;
}

export interface GenerationJob {
  id: string;
  kind: "image" | "music" | "video" | "voice" | "sound";
  status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
  price_usd: number;
  settled_usd: number | null;
  outputs: Array<{
    asset_id: string;
    type: string;
    status: string;
    ai_generated: boolean;
    url: string;
    expires_at: string;
    filename: string;
    bytes: number;
    mime: string;
    sha256: string;
    width: number | null;
    height: number | null;
    duration_s: number | null;
  }>;
  error: string | null;
  created_at: string;
  completed_at: string | null;
  idempotent?: boolean;
}

export interface AccountResponse {
  user_id: string;
  tier: "free" | "builder" | "admin";
  email_verified: boolean;
  plan: string;
  wallet_usd: number;
  status: string;
  limits: {
    requests_per_minute: number;
    requests_per_day: number;
    downloads_per_day: number;
    originals_allowed: boolean;
    generation_allowed: boolean;
    overage_usd_per_1000_calls: number | null;
  };
  usage_today: {
    calls: number;
    calls_remaining: number;
    downloads: number;
    downloads_remaining: number;
    overage_calls: number;
  };
  spending_caps: {
    max_cost_per_call_usd: number;
    max_cost_per_day_usd: number;
  };
  prices: Array<{ kind: string; label: string; price_usd: number; flag: string }>;
  upgrade_url: string;
}

export class MaximoMediaError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryAfter?: number;
  readonly upgradeUrl?: string;

  constructor(opts: { status: number; code: string; message: string; retryAfter?: number; upgradeUrl?: string }) {
    super(opts.message);
    this.name = "MaximoMediaError";
    this.status = opts.status;
    this.code = opts.code;
    this.retryAfter = opts.retryAfter;
    this.upgradeUrl = opts.upgradeUrl;
  }
}

export interface MaximoMediaClientOptions {
  apiKey?: string;
  baseUrl?: string;
  previewToken?: string;
  fetch?: typeof globalThis.fetch;
  timeoutMs?: number;
}

/**
 * Zero-dependency ESM TypeScript client for Maximo Media.
 * Works in Node 20+, Bun, Deno, Cloudflare Workers, and browsers (public endpoints).
 */
export class MaximoMediaClient {
  private readonly apiKey?: string;
  private readonly baseUrl: string;
  private readonly previewToken?: string;
  private readonly fetchImpl: typeof globalThis.fetch;
  private readonly timeoutMs: number;

  constructor(opts: MaximoMediaClientOptions = {}) {
    this.apiKey = opts.apiKey;
    this.baseUrl = (opts.baseUrl || "https://media.maximoai.co").replace(/\/+$/, "");
    this.previewToken = opts.previewToken;
    this.fetchImpl = opts.fetch ?? globalThis.fetch;
    this.timeoutMs = opts.timeoutMs ?? 30_000;
  }

  private async request<T>(
    method: "GET" | "POST" | "PATCH",
    path: string,
    opts: { query?: Record<string, unknown>; body?: unknown; headers?: Record<string, string> } = {},
  ): Promise<T> {
    const qs = new URLSearchParams();
    if (opts.query) {
      for (const [k, v] of Object.entries(opts.query)) {
        if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
      }
    }
    const queryStr = qs.toString();
    const url = `${this.baseUrl}${path}${queryStr ? `?${queryStr}` : ""}`;

    const headers: Record<string, string> = {
      Accept: "application/json",
      ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : {}),
      ...(this.previewToken ? { "X-Media-Preview-Token": this.previewToken } : {}),
      ...(opts.headers ?? {}),
    };

    const res = await this.fetchImpl(url, {
      method,
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    const text = await res.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      parsed = { error: { code: "invalid_response", message: text.slice(0, 200) } };
    }

    if (!res.ok) {
      const errObj = (parsed.error && typeof parsed.error === "object" ? parsed.error : parsed) as Record<string, unknown>;
      throw new MaximoMediaError({
        status: res.status,
        code: String(errObj.code || errObj.error || `http_${res.status}`),
        message: String(errObj.message || `Request failed with HTTP ${res.status}`),
        retryAfter: errObj.retry_after !== undefined ? Number(errObj.retry_after) : undefined,
        upgradeUrl: typeof errObj.upgrade_url === "string" ? errObj.upgrade_url : undefined,
      });
    }

    return parsed as unknown as T;
  }

  search(options: SearchOptions = {}): Promise<SearchResponse> {
    return this.request<SearchResponse>("GET", "/v1/search", { query: options as Record<string, unknown> });
  }

  getAsset(id: string): Promise<MediaAssetDetail> {
    return this.request<MediaAssetDetail>("GET", `/v1/assets/${encodeURIComponent(id)}`);
  }

  downloadAsset(id: string, rendition?: string): Promise<DownloadResponse> {
    return this.request<DownloadResponse>("GET", `/v1/assets/${encodeURIComponent(id)}/download`, {
      query: rendition ? { rendition } : undefined,
    });
  }

  findSimilar(id: string, limit = 12): Promise<{ asset_id: string; items: MediaAssetSummary[] }> {
    return this.request("GET", `/v1/assets/${encodeURIComponent(id)}/similar`, { query: { limit } });
  }

  publishAsset(id: string, opts: { licence?: "maximo-media" | "cc0"; creator_handle?: string } = {}) {
    return this.request<{ id: string; status: string; licence_code: string; licence_url: string; credit_text: string }>(
      "POST",
      `/v1/assets/${encodeURIComponent(id)}/publish`,
      { body: opts },
    );
  }

  listCollections(): Promise<{ items: CollectionSummary[] }> {
    return this.request("GET", "/v1/collections");
  }

  getCollection(slug: string, limit = 24): Promise<CollectionDetail> {
    return this.request("GET", `/v1/collections/${encodeURIComponent(slug)}`, { query: { limit } });
  }

  listNew(opts: { type?: MediaType; date?: string; limit?: number; cursor?: string } = {}): Promise<{
    date: string | null;
    type: MediaType | null;
    items: MediaAssetSummary[];
    next_cursor: string | null;
  }> {
    return this.request("GET", "/v1/new", { query: opts });
  }

  getCredits(ids: string[], format: CreditFormat = "markdown"): Promise<CreditsResponse> {
    return this.request("POST", "/v1/credits", { body: { ids, format } });
  }

  reportAsset(opts: {
    asset_id: string;
    category: "copyright" | "licence_error" | "unsafe_content" | "broken_file" | "other";
    details?: string;
    reporter_email?: string;
  }) {
    return this.request<{ report_id: number; asset_id: string; status: string }>("POST", "/v1/reports", { body: opts });
  }

  generateImage(opts: {
    prompt: string;
    max_cost_usd: number;
    size?: "768" | "1k" | "1.5k" | "2k" | "4k";
    aspect_ratio?: string;
    webhook_url?: string;
    idempotencyKey: string;
  }): Promise<GenerationJob> {
    const { idempotencyKey, ...body } = opts;
    return this.request("POST", "/v1/generate/image", {
      headers: { "Idempotency-Key": idempotencyKey },
      body,
    });
  }

  generateMusic(opts: {
    prompt: string;
    max_cost_usd: number;
    style?: string;
    title?: string;
    instrumental?: boolean;
    webhook_url?: string;
    idempotencyKey: string;
  }): Promise<GenerationJob> {
    const { idempotencyKey, ...body } = opts;
    return this.request("POST", "/v1/generate/music", {
      headers: { "Idempotency-Key": idempotencyKey },
      body,
    });
  }

  getJob(id: string): Promise<GenerationJob> {
    return this.request("GET", `/v1/jobs/${encodeURIComponent(id)}`);
  }

  getAccount(): Promise<AccountResponse> {
    return this.request("GET", "/v1/account");
  }

  updateSpendingCaps(opts: { max_cost_per_call_usd?: number; max_cost_per_day_usd?: number }) {
    return this.request<{ max_cost_per_call_usd: number; max_cost_per_day_usd: number }>("PATCH", "/v1/account/caps", {
      body: opts,
    });
  }
}
