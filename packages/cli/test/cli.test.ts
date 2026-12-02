import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { MaximoMediaClient } from "@maximoai/media-sdk";
import { searchByok } from "../src/byok.js";
import {
  EXIT_AUTH,
  EXIT_ERROR,
  EXIT_OK,
  EXIT_PAYMENT,
  EXIT_QUOTA,
  EXIT_USAGE,
  parseArgv,
  runCli,
} from "../src/cli.js";
import { readManifest, upsertManifestEntry, writeManifest } from "../src/manifest.js";
import { handleStdioRpcMessage } from "../src/stdioMcp.js";

test("cli: parseArgv and manifest lockfile roundtrip", () => {
  const parsed = parseArgv(["search", "emerald", "forest", "--type", "video", "--limit=12", "--json"]);
  assert.deepEqual(parsed.positionals, ["search", "emerald", "forest"]);
  assert.equal(parsed.flags.type, "video");
  assert.equal(parsed.flags.limit, "12");
  assert.equal(parsed.flags.json, true);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mm-manifest-"));
  try {
    let m = readManifest(tmp);
    m = upsertManifestEntry(m, {
      id: "abc12345678",
      rendition: "preview_800_webp",
      filename: "nebula-abc12345678.webp",
      sha256: "a".repeat(64),
      bytes: 1234,
      mime: "image/webp",
      licence: "cc0",
      credit_required: false,
      credit: "Nebula (CC0)",
      added_at: "2026-12-02T00:00:00Z",
    });
    writeManifest(m, tmp);
    const loaded = readManifest(tmp);
    assert.equal(loaded.assets.length, 1);
    assert.equal(loaded.assets[0].id, "abc12345678");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("cli: every command and all exit codes (0, 1, 2, 3, 4, 5) against mock HTTP server", async () => {
  const fileBytes = Buffer.from("mock-image-payload-bytes");
  const fileSha = crypto.createHash("sha256").update(fileBytes).digest("hex");
  let jobPolls = 0;

  const server = http.createServer((req, res) => {
    const u = new URL(req.url || "/", "http://127.0.0.1");
    const auth = req.headers.authorization || "";
    const json = (status: number, body: unknown, headers: Record<string, string> = {}) => {
      res.writeHead(status, { "Content-Type": "application/json", ...headers });
      res.end(JSON.stringify(body));
    };

    if (u.pathname === "/files/earth-asset001.avif") {
      res.writeHead(200, { "Content-Type": "image/avif" });
      res.end(fileBytes);
      return;
    }
    if (u.pathname === "/v1/account") {
      if (auth !== "Bearer valid_cli_key") {
        return json(401, { error: { code: "unauthorized", message: "Invalid key" } });
      }
      return json(200, {
        user_id: "77",
        tier: "builder",
        plan: "pro",
        wallet_usd: 15.0,
        limits: { requests_per_day: 50000, downloads_per_day: 5000 },
        usage_today: { calls: 12, downloads: 2 },
        spending_caps: { max_cost_per_call_usd: 1.0, max_cost_per_day_usd: 10.0 },
        prices: { image: { "1k": 0.05 }, music: { song: 0.12 } },
      });
    }
    if (u.pathname === "/v1/search") {
      if (u.searchParams.get("q") === "trigger_quota") {
        return json(429, { error: { code: "rate_limited", message: "Too many requests", retry_after: 30 } }, { "Retry-After": "30" });
      }
      if (u.searchParams.get("q") === "trigger_server_error") {
        return json(500, { error: { code: "internal_error", message: "Boom" } });
      }
      return json(200, {
        items: [
          {
            id: "asset001",
            type: "image",
            title: "Earth Horizon",
            url: "https://maximoai.co/media/photo/earth-horizon-asset001",
            licence: { code: "pd-us-gov", label: "Public Domain", url: "https://www.usa.gov/government-copyright", credit_required: false, share_alike: false },
            credit_text: '"Earth Horizon" by NASA (Public Domain)',
            ai_generated: false,
            width: 2400,
            height: 1600,
            duration_s: null,
            bpm: null,
            preview_url: null,
            thumbnail_url: null,
          },
        ],
        next_cursor: null,
        total_estimate: 1,
        licence_filter: u.searchParams.get("licence") || "no_credit",
        query_ms: 4,
      });
    }
    if (u.pathname === "/v1/new") {
      return json(200, {
        items: [{ id: "asset001", type: "image", title: "Earth Horizon", url: "https://maximoai.co/media/photo/earth-horizon-asset001", licence: { code: "cc0", label: "CC0", url: "https://creativecommons.org/publicdomain/zero/1.0/", credit_required: false, share_alike: false }, credit_text: "Earth Horizon", ai_generated: false, width: 2400, height: 1600, duration_s: null, bpm: null, preview_url: null, thumbnail_url: null }],
      });
    }
    if (u.pathname === "/v1/assets/asset001") {
      return json(200, {
        id: "asset001",
        type: "image",
        title: "Earth Horizon",
        url: "https://maximoai.co/media/photo/earth-horizon-asset001",
        licence: { code: "pd-us-gov", label: "Public Domain", url: "https://www.usa.gov/government-copyright", credit_required: false, share_alike: false },
        credit_text: '"Earth Horizon" by NASA (Public Domain)',
        credits: { plain: '"Earth Horizon" by NASA (Public Domain)', markdown: '- "Earth Horizon" by NASA' },
        source: { id: "nasa-media", name: "NASA", url: "https://images.nasa.gov" },
        ai_generated: false,
        width: 2400,
        height: 1600,
        duration_s: null,
        bpm: null,
        preview_url: null,
        thumbnail_url: null,
      });
    }
    if (u.pathname === "/v1/assets/asset001/similar") {
      return json(200, {
        items: [{ id: "asset002", type: "image", title: "Moon Rise" }],
      });
    }
    if (u.pathname === "/v1/assets/asset001/download") {
      const port = (server.address() as { port: number }).port;
      return json(200, {
        asset_id: "asset001",
        rendition: u.searchParams.get("rendition") || "web_2400_avif",
        url: `http://127.0.0.1:${port}/files/earth-asset001.avif`,
        expires_at: "2026-12-02T16:00:00Z",
        filename: "earth-asset001.avif",
        bytes: fileBytes.length,
        mime: "image/avif",
        sha256: fileSha,
        credit: '"Earth Horizon" by NASA (Public Domain)',
        licence: { code: "pd-us-gov", label: "Public Domain", url: "https://www.usa.gov/government-copyright", credit_required: false, share_alike: false },
      });
    }
    if (u.pathname === "/v1/credits") {
      return json(200, { format: "markdown", count: 1, credit_block: '- "Earth Horizon" by NASA (Public Domain)', items: [] });
    }
    if (u.pathname === "/v1/generate/image" || u.pathname === "/v1/generate/music") {
      if (auth === "Bearer low_balance_key") {
        return json(402, { error: { code: "insufficient_wallet_balance", message: "Top up wallet", upgrade_url: "https://maximoai.co/billing" } });
      }
      return json(202, { id: "job_001", kind: u.pathname.endsWith("music") ? "music" : "image", status: "queued", price_usd: 0.05, settled_usd: null, outputs: [] });
    }
    if (u.pathname === "/v1/jobs/job_001") {
      jobPolls += 1;
      return json(200, { id: "job_001", kind: "image", status: "succeeded", price_usd: 0.05, settled_usd: 0.05, outputs: [{ id: "gen001" }] });
    }
    return json(404, { error: { code: "not_found", message: "Not found" } });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mm-cli-e2e-"));
  const cfgDir = path.join(tmpDir, "cfg");
  const prevCwd = process.cwd();
  const prevEnv = {
    MAXIMO_MEDIA_CONFIG_DIR: process.env.MAXIMO_MEDIA_CONFIG_DIR,
    MAXIMO_MEDIA_API_URL: process.env.MAXIMO_MEDIA_API_URL,
    MAXIMO_API_KEY: process.env.MAXIMO_API_KEY,
    MAXIMO_MEDIA_NO_OPEN: process.env.MAXIMO_MEDIA_NO_OPEN,
  };

  process.env.MAXIMO_MEDIA_CONFIG_DIR = cfgDir;
  process.env.MAXIMO_MEDIA_API_URL = baseUrl;
  delete process.env.MAXIMO_API_KEY;
  process.env.MAXIMO_MEDIA_NO_OPEN = "1";
  process.chdir(tmpDir);

  try {
    // Help & version
    assert.equal(await runCli(["--help"]), EXIT_OK);
    assert.equal(await runCli(["--version"]), EXIT_OK);

    // Exit code 2 (usage)
    assert.equal(await runCli(["unknown-cmd"]), EXIT_USAGE);
    assert.equal(await runCli(["generate", "image", "missing max cost"]), EXIT_USAGE);

    // Exit code 3 (auth) when not signed in
    assert.equal(await runCli(["whoami"]), EXIT_AUTH);

    // login --key, whoami, account
    assert.equal(await runCli(["login", "--key", "valid_cli_key", "--api-url", baseUrl, "--json"]), EXIT_OK);
    assert.equal(fs.statSync(path.join(cfgDir, "config.json")).mode & 0o777, 0o600);
    assert.equal(await runCli(["whoami", "--json"]), EXIT_OK);
    assert.equal(await runCli(["account"]), EXIT_OK);

    // search, get, open, similar, new, popular
    assert.equal(await runCli(["search", "earth", "--type", "image", "--json"]), EXIT_OK);
    assert.equal(await runCli(["search", "earth", "--ndjson"]), EXIT_OK);
    assert.equal(await runCli(["get", "asset001", "--json"]), EXIT_OK);
    assert.equal(await runCli(["open", "asset001"]), EXIT_OK);
    assert.equal(await runCli(["similar", "asset001", "--json"]), EXIT_OK);
    assert.equal(await runCli(["new", "--type", "image", "--json"]), EXIT_OK);
    assert.equal(await runCli(["popular", "--type", "image"]), EXIT_OK);

    // download with --credits + SHA-256 verification
    const dlDir = path.join(tmpDir, "downloads");
    assert.equal(await runCli(["download", "asset001", "-o", dlDir, "--size", "2400", "--credits", "--json"]), EXIT_OK);
    assert.ok(fs.existsSync(path.join(dlDir, "earth-asset001.avif")));
    assert.ok(fs.existsSync(path.join(dlDir, "CREDITS.md")));

    // add + pull (manifest lockfile) + credits from manifest
    assert.equal(await runCli(["add", "asset001", "--size", "2400", "-o", "locked_media", "--json"]), EXIT_OK);
    assert.equal(await runCli(["pull", "--json"]), EXIT_OK);
    assert.ok(fs.existsSync(path.join(tmpDir, "locked_media", "earth-asset001.avif")));
    assert.equal(await runCli(["pull", "--json"]), EXIT_OK); // second pull verifies cached SHA-256
    assert.equal(await runCli(["credits", "--format", "md"]), EXIT_OK);

    // generate image (--wait) & jobs
    assert.equal(await runCli(["generate", "image", "emerald horizon", "--max-cost", "0.10", "--wait", "--json"]), EXIT_OK);
    assert.ok(jobPolls >= 1);
    assert.equal(await runCli(["jobs", "job_001"]), EXIT_OK);

    // Exit code 4 (quota / 429), Exit code 5 (payment / 402), Exit code 1 (server 500)
    assert.equal(await runCli(["search", "trigger_quota"]), EXIT_QUOTA);
    assert.equal(await runCli(["generate", "music", "ambient synth", "--max-cost", "0.20", "--key", "low_balance_key"]), EXIT_PAYMENT);
    assert.equal(await runCli(["search", "trigger_server_error"]), EXIT_ERROR);

    // logout clears credentials
    assert.equal(await runCli(["logout"]), EXIT_OK);
    assert.equal(await runCli(["whoami"]), EXIT_AUTH);
  } finally {
    process.chdir(prevCwd);
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("cli: BYOK connector calls upstream directly with client key and returns attribution", async () => {
  const prev = process.env.UNSPLASH_ACCESS_KEY;
  process.env.UNSPLASH_ACCESS_KEY = "byok_test_key";
  try {
    let hitUrl = "";
    const out = await searchByok({
      source: "unsplash",
      query: "forest",
      limit: 2,
      fetchImpl: async (u) => {
        hitUrl = String(u);
        return new Response(
          JSON.stringify({
            results: [{ id: "u1", alt_description: "Misty forest", width: 3000, height: 2000, links: { html: "https://unsplash.com/photos/u1" }, urls: { regular: "https://images.unsplash.com/u1" }, user: { name: "Jane Doe", links: { html: "https://unsplash.com/@janedoe" } } }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      },
    });
    assert.match(hitUrl, /^https:\/\/api\.unsplash\.com\//);
    assert.equal(out.items.length, 1);
    assert.match(out.items[0].credit_text, /Jane Doe/);
  } finally {
    if (prev === undefined) delete process.env.UNSPLASH_ACCESS_KEY;
    else process.env.UNSPLASH_ACCESS_KEY = prev;
  }
});

test("cli: local stdio MCP handles initialize, tools/list, prompts/list, and tools/call", async () => {
  const client = new MaximoMediaClient({
    baseUrl: "https://media.maximoai.co",
    fetch: async () =>
      new Response(
        JSON.stringify({ items: [{ id: "x1", type: "image", title: "Sunset", url: "https://maximoai.co/media/photo/sunset-x1", licence: { code: "cc0", label: "CC0", url: "https://creativecommons.org/publicdomain/zero/1.0/", credit_required: false, share_alike: false }, credit_text: "Sunset", ai_generated: false, width: 2400, height: 1600, duration_s: null, bpm: null, preview_url: null, thumbnail_url: null }], next_cursor: null, total_estimate: 1, licence_filter: "no_credit", query_ms: 4 }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
  });

  const init = await handleStdioRpcMessage(client, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2026-07-28" } });
  assert.equal((init?.result as { serverInfo: { name: string } }).serverInfo.name, "co.maximoai/media");

  const tools = await handleStdioRpcMessage(client, { jsonrpc: "2.0", id: 2, method: "tools/list" });
  assert.equal((tools?.result as { tools: unknown[] }).tools.length, 10);

  const search = await handleStdioRpcMessage(client, { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "search_media", arguments: { q: "sunset" } } });
  assert.equal((search?.result as { structuredContent: { items: Array<{ id: string }> } }).structuredContent.items[0].id, "x1");
});
