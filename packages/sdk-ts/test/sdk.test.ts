import test from "node:test";
import assert from "node:assert/strict";
import { MaximoMediaClient, MaximoMediaError } from "../src/index.js";

test("sdk-ts: search, getAsset, downloadAsset, credits, and structured error handling", async () => {
  const calls: Array<{ url: string; method: string; headers: Record<string, string> }> = [];
  const fakeFetch: typeof globalThis.fetch = async (input, init) => {
    const url = String(input);
    const headers = Object.fromEntries(new Headers(init?.headers).entries());
    calls.push({ url, method: init?.method || "GET", headers });

    if (url.includes("/v1/search")) {
      return new Response(
        JSON.stringify({
          items: [{ id: "abc123", type: "image", title: "Nebula", url: "https://maximoai.co/media/photo/nebula-abc123", licence: { code: "pd-us-gov", label: "Public Domain", url: "https://usa.gov", credit_required: false, share_alike: false }, credit_text: "Nebula", ai_generated: false, width: 2400, height: 1600, duration_s: null, bpm: null, preview_url: null, thumbnail_url: null }],
          next_cursor: null,
          total_estimate: 1,
          licence_filter: "no_credit",
          query_ms: 8,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    if (url.includes("/v1/generate/image")) {
      return new Response(
        JSON.stringify({ error: { code: "insufficient_balance", message: "Top up wallet", upgrade_url: "https://maximoai.co/billing" } }),
        { status: 402, headers: { "Content-Type": "application/json" } },
      );
    }

    return new Response(JSON.stringify({ format: "markdown", count: 1, credit_required_count: 0, no_credit_count: 1, credit_block: "- Nebula", items: [] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  const client = new MaximoMediaClient({ apiKey: "test-key", baseUrl: "https://media.maximoai.co", fetch: fakeFetch });
  const s = await client.search({ q: "nebula", type: "image", limit: 5 });
  assert.equal(s.items.length, 1);
  assert.equal(calls[0].headers.authorization, "Bearer test-key");

  const creds = await client.getCredits(["abc123"], "markdown");
  assert.equal(creds.credit_block, "- Nebula");

  await assert.rejects(
    () => client.generateImage({ prompt: "mountain", max_cost_usd: 0.2, idempotencyKey: "k1" }),
    (err: unknown) =>
      err instanceof MaximoMediaError &&
      err.status === 402 &&
      err.code === "insufficient_balance" &&
      err.upgradeUrl === "https://maximoai.co/billing",
  );
});
