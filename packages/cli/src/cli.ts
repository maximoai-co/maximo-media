import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import {
  MaximoMediaClient,
  MaximoMediaError,
  type CreditFormat,
  type MediaType,
  type Orientation,
  type SearchSort,
} from "@maximoai/media-sdk";
import { BYOK_SOURCES, searchByok, type ByokSource } from "./byok.js";
import { clearConfig, readConfig, resolveRuntimeConfig, writeConfig } from "./config.js";
import { readManifest, sha256File, upsertManifestEntry, writeManifest } from "./manifest.js";
import { runStdioMcpServer } from "./stdioMcp.js";

const VERSION = "0.1.1";

// Section 14 exact exit codes: 0 ok, 1 error, 2 usage, 3 auth, 4 quota, 5 payment
export const EXIT_OK = 0;
export const EXIT_ERROR = 1;
export const EXIT_USAGE = 2;
export const EXIT_AUTH = 3;
export const EXIT_QUOTA = 4;
export const EXIT_PAYMENT = 5;

function exitCodeForError(err: unknown): number {
  if (err instanceof MaximoMediaError) {
    if (err.status === 401 || err.status === 403) return EXIT_AUTH;
    if (err.status === 429) return EXIT_QUOTA;
    if (err.status === 402) return EXIT_PAYMENT;
    if (err.status === 400) return EXIT_USAGE;
  }
  return EXIT_ERROR;
}

interface ParsedArgs {
  positionals: string[];
  flags: Record<string, string | boolean>;
}

export function parseArgv(argv: string[]): ParsedArgs {
  const positionals: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "--") {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (token.startsWith("--")) {
      const eq = token.indexOf("=");
      if (eq !== -1) {
        flags[token.slice(2, eq)] = token.slice(eq + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith("-")) {
          flags[key] = next;
          i += 1;
        } else {
          flags[key] = true;
        }
      }
    } else if (token.startsWith("-") && token.length === 2) {
      const key = token.slice(1);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith("-")) {
        flags[key] = next;
        i += 1;
      } else {
        flags[key] = true;
      }
    } else {
      positionals.push(token);
    }
  }
  return { positionals, flags };
}

function strFlag(flags: Record<string, string | boolean>, ...names: string[]): string | undefined {
  for (const n of names) {
    const v = flags[n];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return undefined;
}

function numFlag(flags: Record<string, string | boolean>, ...names: string[]): number | undefined {
  const s = strFlag(flags, ...names);
  if (s === undefined) return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

function boolFlag(flags: Record<string, string | boolean>, ...names: string[]): boolean {
  return names.some((n) => flags[n] === true || flags[n] === "true" || flags[n] === "1");
}

function openBrowser(url: string): void {
  if (process.env.MAXIMO_MEDIA_NO_OPEN === "1") return;
  const cmd = process.platform === "darwin" ? "open" : process.platform === "win32" ? "cmd" : "xdg-open";
  const args = process.platform === "win32" ? ["/c", "start", "", url] : [url];
  execFile(cmd, args, () => {});
}

function mapSizeToRendition(size: string | undefined): string | undefined {
  if (!size) return undefined;
  const s = size.trim().toLowerCase();
  const map: Record<string, string> = {
    original: "original",
    "400": "thumb_400_webp",
    "800": "preview_800_webp",
    "1600": "web_1600_jpeg",
    "2400": "web_2400_avif",
    "480p": "preview_480p_mp4",
    "1080p": "original",
    mp3: "preview_30s_mp3",
    opus: "preview_30s_opus",
    wav: "original",
  };
  return map[s] || s;
}

function normalizeCreditFormat(raw: string | undefined): CreditFormat {
  const f = (raw || "md").trim().toLowerCase();
  if (f === "md" || f === "markdown") return "markdown";
  if (f === "txt" || f === "plain") return "plain";
  if (f === "html") return "html";
  if (f === "json") return "json";
  if (f === "endcard" || f === "end_card") return "end_card";
  return "markdown";
}

function printHelp(): void {
  process.stdout.write(`maximo-media v${VERSION} — Maximo Media CLI & local stdio MCP server

Usage:
  maximo-media <command> [arguments] [options]

Commands:
  login [--key <api-key>] [--api-url <url>]    Sign in via Maximo OAuth or API key
  logout                                       Remove local credentials
  whoami                                       Show current Maximo account & tier
  search <query> [filters]                     Search open-licence media (default: No credit needed)
  get <id>                                     Show full asset metadata, renditions & credits
  open <id>                                    Open asset page in browser
  download <id...> [-o dir] [--size ...]       Download asset files (--credits writes CREDITS.md)
  similar <id>                                 Find similar assets
  new [--type ...] [--date YYYY-MM-DD]         Browse new additions
  popular [--type ...]                         Browse popular assets
  credits [id...] [--format md|txt|html|endcard]  Build credits (reads maximo-media.json if no ids)
  add <id...> [--size ...] [-o dir]            Add assets to maximo-media.json manifest lockfile
  pull                                         Download all assets in maximo-media.json and verify SHA-256
  generate image|music "<prompt>" --max-cost <usd> [--size 1k|2k|4k] [--wait]
  jobs <id>                                    Inspect your generation job status & outputs
  account                                      Show tier, rate limits, wallet balance & prices
  mcp                                          Start local stdio MCP server (with optional BYOK sources)

BYOK client-side sources (direct from your machine; never sent to Maximo servers):
  --source unsplash   (requires UNSPLASH_ACCESS_KEY)
  --source pexels     (requires PEXELS_API_KEY)
  --source pixabay    (requires PIXABAY_API_KEY)
  --source coverr     (requires COVERR_API_KEY)

Exit codes: 0 ok, 1 error, 2 usage, 3 auth, 4 quota, 5 payment.
`);
}

async function runDeviceOAuthLogin(apiUrl: string): Promise<string> {
  if (!process.stdin.isTTY) {
    throw new Error("Non-interactive terminal detected. Pass --key <key> or set MAXIMO_API_KEY.");
  }
  const verifier = crypto.randomBytes(32).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  const state = crypto.randomBytes(12).toString("hex");

  return new Promise<string>((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      try {
        const u = new URL(req.url || "/", "http://127.0.0.1");
        if (u.pathname !== "/callback") {
          res.writeHead(404).end("Not found");
          return;
        }
        const code = u.searchParams.get("code");
        const gotState = u.searchParams.get("state");
        if (!code || gotState !== state) {
          res.writeHead(400).end("Invalid OAuth callback");
          return;
        }
        const redirectUri = `http://127.0.0.1:${(server.address() as { port: number }).port}/callback`;
        const tokRes = await fetch(`${apiUrl}/oauth/token`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            grant_type: "authorization_code",
            code,
            client_id: clientId,
            redirect_uri: redirectUri,
            code_verifier: verifier,
          }),
        });
        const tokJson = (await tokRes.json()) as { access_token?: string; error_description?: string };
        if (!tokRes.ok || !tokJson.access_token) {
          res.writeHead(500).end("Token exchange failed");
          server.close();
          reject(new Error(tokJson.error_description || "Token exchange failed"));
          return;
        }
        res.writeHead(200, { "Content-Type": "text/html" }).end("<h2>Signed in to Maximo Media. You may close this tab.</h2>");
        server.close();
        resolve(tokJson.access_token);
      } catch (err) {
        server.close();
        reject(err);
      }
    });

    let clientId = "";
    server.listen(0, "127.0.0.1", async () => {
      try {
        const port = (server.address() as { port: number }).port;
        const redirectUri = `http://127.0.0.1:${port}/callback`;
        const regRes = await fetch(`${apiUrl}/oauth/register`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ client_name: "Maximo Media CLI", redirect_uris: [redirectUri] }),
        });
        const reg = (await regRes.json()) as { client_id?: string };
        if (!regRes.ok || !reg.client_id) {
          throw new Error("Unable to register CLI OAuth client; use --key <MAXIMO_API_KEY> instead.");
        }
        clientId = reg.client_id;
        const authUrl = `${apiUrl}/oauth/authorize?${new URLSearchParams({
          response_type: "code",
          client_id: clientId,
          redirect_uri: redirectUri,
          code_challenge: challenge,
          code_challenge_method: "S256",
          state,
        }).toString()}`;
        process.stderr.write(`Open this URL to sign in with Maximo:\n  ${authUrl}\n`);
        openBrowser(authUrl);
      } catch (err) {
        server.close();
        reject(err);
      }
    });

    setTimeout(() => {
      server.close();
      reject(new Error("Sign-in timed out after 3 minutes."));
    }, 180_000).unref();
  });
}

export async function runCli(argv: string[]): Promise<number> {
  const { positionals, flags } = parseArgv(argv);
  const cmd = positionals[0];

  if (cmd === "version" || boolFlag(flags, "version", "v")) {
    process.stdout.write(`${VERSION}\n`);
    return EXIT_OK;
  }
  if (!cmd || cmd === "help" || boolFlag(flags, "help", "h")) {
    printHelp();
    return EXIT_OK;
  }

  const runtime = resolveRuntimeConfig();
  const apiUrl = strFlag(flags, "api-url") || runtime.apiUrl;
  const apiKey = strFlag(flags, "key") || runtime.apiKey;
  const previewToken = strFlag(flags, "preview-token") || runtime.previewToken;
  const asJson = boolFlag(flags, "json");
  const asNdjson = boolFlag(flags, "ndjson");

  const client = new MaximoMediaClient({ apiKey, baseUrl: apiUrl, previewToken });

  try {
    if (cmd === "mcp") {
      await runStdioMcpServer(client);
      return EXIT_OK;
    }

    if (cmd === "login") {
      const providedKey = strFlag(flags, "key");
      const token = providedKey || (await runDeviceOAuthLogin(apiUrl));
      const checkClient = new MaximoMediaClient({ apiKey: token, baseUrl: apiUrl, previewToken });
      const acc = await checkClient.getAccount();
      const prev = readConfig();
      writeConfig({ ...prev, apiKey: token, apiUrl, ...(previewToken ? { previewToken } : {}) });
      if (asJson) {
        process.stdout.write(JSON.stringify({ ok: true, user_id: acc.user_id, tier: acc.tier }, null, 2) + "\n");
      } else {
        process.stdout.write(`Signed in as Maximo user #${acc.user_id} (tier: ${acc.tier}, wallet: $${acc.wallet_usd.toFixed(2)})\n`);
      }
      return EXIT_OK;
    }

    if (cmd === "logout") {
      clearConfig();
      process.stdout.write("Signed out and removed local Maximo Media credentials.\n");
      return EXIT_OK;
    }

    if (cmd === "whoami" || cmd === "account") {
      if (!apiKey) {
        process.stderr.write("Not signed in. Run `maximo-media login --key <MAXIMO_API_KEY>` or set MAXIMO_API_KEY.\n");
        return EXIT_AUTH;
      }
      const acc = await client.getAccount();
      if (asJson) {
        process.stdout.write(JSON.stringify(acc, null, 2) + "\n");
      } else {
        process.stdout.write(
          `User #${acc.user_id} | Tier: ${acc.tier} | Plan: ${acc.plan} | Wallet: $${acc.wallet_usd.toFixed(2)}\n` +
            `API today: ${acc.usage_today.calls}/${acc.limits.requests_per_day} | Downloads today: ${acc.usage_today.downloads}/${acc.limits.downloads_per_day}\n` +
            `Spending caps: $${acc.spending_caps.max_cost_per_call_usd}/call, $${acc.spending_caps.max_cost_per_day_usd}/day\n`,
        );
      }
      return EXIT_OK;
    }

    if (cmd === "search") {
      const query = positionals.slice(1).join(" ").trim();
      const source = strFlag(flags, "source")?.toLowerCase();
      const type = strFlag(flags, "type") as MediaType | undefined;
      const limit = numFlag(flags, "limit") ?? 24;

      if (source && BYOK_SOURCES.has(source)) {
        const res = await searchByok({ source: source as ByokSource, query, type, limit });
        if (asNdjson) {
          for (const it of res.items) process.stdout.write(JSON.stringify(it) + "\n");
        } else if (asJson) {
          process.stdout.write(JSON.stringify(res, null, 2) + "\n");
        } else {
          process.stdout.write(`[BYOK ${res.source}] ${res.items.length} results (${res.terms_url})\n`);
          for (const it of res.items) {
            process.stdout.write(`  ${it.id.padEnd(22)} [${it.type}] ${it.title} — ${it.credit_text}\n`);
          }
        }
        return EXIT_OK;
      }

      const res = await client.search({
        q: query || undefined,
        type,
        licence: strFlag(flags, "licence") || "no_credit",
        orientation: strFlag(flags, "orientation") as Orientation | undefined,
        min_width: numFlag(flags, "min-width"),
        min_height: numFlag(flags, "min-height"),
        duration_min: numFlag(flags, "duration-min"),
        duration_max: numFlag(flags, "duration-max"),
        bpm_min: numFlag(flags, "bpm-min"),
        bpm_max: numFlag(flags, "bpm-max"),
        mood: strFlag(flags, "mood"),
        colour: strFlag(flags, "colour", "color"),
        source,
        sort: strFlag(flags, "sort") as SearchSort | undefined,
        cursor: strFlag(flags, "cursor"),
        limit,
        fields: strFlag(flags, "fields") as "compact" | "default" | "full" | undefined,
      });

      if (asNdjson) {
        for (const it of res.items) process.stdout.write(JSON.stringify(it) + "\n");
      } else if (asJson) {
        process.stdout.write(JSON.stringify(res, null, 2) + "\n");
      } else {
        for (const it of res.items) {
          const lic = it.licence.credit_required ? it.licence.label : "No credit";
          process.stdout.write(`${it.id}  [${it.type.padEnd(5)}]  (${lic.padEnd(10)})  ${it.title}\n`);
        }
      }
      return EXIT_OK;
    }

    if (cmd === "get") {
      const id = positionals[1];
      if (!id) {
        process.stderr.write("Usage: maximo-media get <id>\n");
        return EXIT_USAGE;
      }
      const asset = await client.getAsset(id);
      if (asJson) {
        process.stdout.write(JSON.stringify(asset, null, 2) + "\n");
      } else {
        process.stdout.write(`${asset.title} (${asset.id})\n`);
        process.stdout.write(`Type: ${asset.type} | Licence: ${asset.licence.label} (${asset.licence.credit_required ? "credit required" : "no credit needed"})\n`);
        process.stdout.write(`Source: ${asset.source?.name || ""} — ${asset.source?.url || ""}\n`);
        process.stdout.write(`Credit: ${asset.credits.plain}\n`);
        process.stdout.write(`URL: ${asset.url}\n`);
      }
      return EXIT_OK;
    }

    if (cmd === "open") {
      const id = positionals[1];
      if (!id) {
        process.stderr.write("Usage: maximo-media open <id>\n");
        return EXIT_USAGE;
      }
      const asset = await client.getAsset(id);
      openBrowser(asset.url);
      process.stdout.write(`${asset.url}\n`);
      return EXIT_OK;
    }

    if (cmd === "similar") {
      const id = positionals[1];
      if (!id) {
        process.stderr.write("Usage: maximo-media similar <id>\n");
        return EXIT_USAGE;
      }
      const res = await client.findSimilar(id, numFlag(flags, "limit") ?? 12);
      if (asJson) process.stdout.write(JSON.stringify(res, null, 2) + "\n");
      else for (const it of res.items) process.stdout.write(`${it.id}  [${it.type}]  ${it.title}\n`);
      return EXIT_OK;
    }

    if (cmd === "new" || cmd === "popular") {
      const type = strFlag(flags, "type") as MediaType | undefined;
      const limit = numFlag(flags, "limit") ?? 24;
      const res =
        cmd === "new"
          ? await client.listNew({ type, date: strFlag(flags, "date"), limit })
          : await client.search({ sort: "popular", type, limit });
      if (asNdjson) {
        for (const it of res.items) process.stdout.write(JSON.stringify(it) + "\n");
      } else if (asJson) {
        process.stdout.write(JSON.stringify(res, null, 2) + "\n");
      } else {
        for (const it of res.items) process.stdout.write(`${it.id}  [${it.type}]  ${it.title}\n`);
      }
      return EXIT_OK;
    }

    if (cmd === "download") {
      const ids = positionals.slice(1);
      if (ids.length === 0) {
        process.stderr.write("Usage: maximo-media download <id...> [-o dir] [--size ...] [--credits]\n");
        return EXIT_USAGE;
      }
      const outDir = path.resolve(strFlag(flags, "o", "out", "output") || ".");
      fs.mkdirSync(outDir, { recursive: true });
      const rendition = mapSizeToRendition(strFlag(flags, "size", "rendition"));
      const writeCredits = boolFlag(flags, "credits");
      const downloaded: Array<{ id: string; file: string; sha256: string | null; credit: string }> = [];

      for (const id of ids) {
        const dl = await client.downloadAsset(id, rendition);
        const fileRes = await fetch(dl.url);
        if (!fileRes.ok) throw new Error(`Failed downloading ${dl.filename} (HTTP ${fileRes.status})`);
        const buf = Buffer.from(await fileRes.arrayBuffer());
        const dest = path.join(outDir, dl.filename);
        fs.writeFileSync(dest, buf);
        if (dl.sha256) {
          const actual = crypto.createHash("sha256").update(buf).digest("hex");
          if (actual !== dl.sha256) throw new Error(`SHA-256 mismatch for ${dl.filename}`);
        }
        downloaded.push({ id, file: dest, sha256: dl.sha256, credit: dl.credit });
      }

      if (writeCredits) {
        const creds = await client.getCredits(ids, "markdown");
        fs.writeFileSync(path.join(outDir, "CREDITS.md"), `# Media Credits\n\n${creds.credit_block}\n`, "utf8");
      }

      if (asJson) {
        process.stdout.write(JSON.stringify({ downloaded }, null, 2) + "\n");
      } else {
        for (const d of downloaded) process.stdout.write(`Saved ${d.file}\n`);
      }
      return EXIT_OK;
    }

    if (cmd === "add") {
      const ids = positionals.slice(1);
      if (ids.length === 0) {
        process.stderr.write("Usage: maximo-media add <id...> [--size ...] [-o dir]\n");
        return EXIT_USAGE;
      }
      const rendition = mapSizeToRendition(strFlag(flags, "size", "rendition"));
      let manifest = readManifest();
      const outDirOverride = strFlag(flags, "o", "out");
      if (outDirOverride) manifest.output_dir = outDirOverride;

      for (const id of ids) {
        const dl = await client.downloadAsset(id, rendition);
        manifest = upsertManifestEntry(manifest, {
          id: dl.asset_id,
          rendition: dl.rendition,
          filename: dl.filename,
          sha256: dl.sha256,
          bytes: dl.bytes,
          mime: dl.mime,
          licence: dl.licence.code,
          credit_required: dl.licence.credit_required,
          credit: dl.credit,
          added_at: new Date().toISOString(),
        });
      }
      const file = writeManifest(manifest);
      if (asJson) process.stdout.write(JSON.stringify({ manifest: file, count: manifest.assets.length }, null, 2) + "\n");
      else process.stdout.write(`Updated ${file} (${manifest.assets.length} locked assets).\n`);
      return EXIT_OK;
    }

    if (cmd === "pull") {
      const manifest = readManifest();
      const outDir = path.resolve(manifest.output_dir || "media");
      fs.mkdirSync(outDir, { recursive: true });
      let pulled = 0;
      let verified = 0;

      for (const entry of manifest.assets) {
        const dest = path.join(outDir, entry.filename);
        if (fs.existsSync(dest) && entry.sha256 && sha256File(dest) === entry.sha256) {
          verified += 1;
          continue;
        }
        const dl = await client.downloadAsset(entry.id, entry.rendition);
        const res = await fetch(dl.url);
        if (!res.ok) throw new Error(`Failed pulling ${entry.filename} (HTTP ${res.status})`);
        const buf = Buffer.from(await res.arrayBuffer());
        if (entry.sha256) {
          const actual = crypto.createHash("sha256").update(buf).digest("hex");
          if (actual !== entry.sha256) throw new Error(`Hash mismatch pulling ${entry.filename}`);
        }
        fs.writeFileSync(dest, buf);
        pulled += 1;
      }

      if (asJson) process.stdout.write(JSON.stringify({ pulled, verified, dir: outDir }, null, 2) + "\n");
      else process.stdout.write(`Pull complete: ${pulled} downloaded, ${verified} already up-to-date in ${outDir}.\n`);
      return EXIT_OK;
    }

    if (cmd === "credits") {
      let ids = positionals.slice(1);
      const format = normalizeCreditFormat(strFlag(flags, "format", "f"));
      if (ids.length === 0) {
        const manifest = readManifest();
        ids = manifest.assets.map((a) => a.id);
      }
      if (ids.length === 0) {
        process.stderr.write("No asset IDs provided and maximo-media.json has no assets.\n");
        return EXIT_USAGE;
      }
      const res = await client.getCredits(ids, format);
      if (asJson) process.stdout.write(JSON.stringify(res, null, 2) + "\n");
      else process.stdout.write(res.credit_block + "\n");
      return EXIT_OK;
    }

    if (cmd === "generate") {
      const kind = positionals[1];
      const prompt = positionals.slice(2).join(" ").trim();
      const maxCost = numFlag(flags, "max-cost", "max_cost_usd");
      if (!kind || !["image", "music"].includes(kind) || !prompt || !maxCost) {
        process.stderr.write('Usage: maximo-media generate image|music "<prompt>" --max-cost <usd> [--size 1k|2k|4k] [--wait]\n');
        return EXIT_USAGE;
      }
      const idempotencyKey = strFlag(flags, "idempotency-key") || `cli_${crypto.randomBytes(10).toString("hex")}`;
      let job =
        kind === "image"
          ? await client.generateImage({
              prompt,
              max_cost_usd: maxCost,
              size: strFlag(flags, "size") as "768" | "1k" | "1.5k" | "2k" | "4k" | undefined,
              aspect_ratio: strFlag(flags, "aspect"),
              idempotencyKey,
            })
          : await client.generateMusic({
              prompt,
              max_cost_usd: maxCost,
              style: strFlag(flags, "style"),
              title: strFlag(flags, "title"),
              instrumental: boolFlag(flags, "instrumental"),
              idempotencyKey,
            });
      if (boolFlag(flags, "wait")) {
        const deadline = Date.now() + 180_000;
        while ((job.status === "queued" || job.status === "running") && Date.now() < deadline) {
          await new Promise((r) => setTimeout(r, 1500));
          job = await client.getJob(job.id);
        }
      }
      if (asJson) process.stdout.write(JSON.stringify(job, null, 2) + "\n");
      else process.stdout.write(`Job ${job.id}: ${job.status} (charged: $${(job.settled_usd ?? job.price_usd).toFixed(2)})\n`);
      return job.status === "failed" || job.status === "cancelled" ? EXIT_ERROR : EXIT_OK;
    }

    if (cmd === "jobs") {
      const id = positionals[1];
      if (!id) {
        process.stderr.write("Usage: maximo-media jobs <id>\n");
        return EXIT_USAGE;
      }
      const job = await client.getJob(id);
      process.stdout.write(JSON.stringify(job, null, 2) + "\n");
      return EXIT_OK;
    }

    process.stderr.write(`Unknown command: ${cmd}\n`);
    return EXIT_USAGE;
  } catch (err) {
    const code = exitCodeForError(err);
    const msg = err instanceof Error ? err.message : String(err);
    if (asJson) {
      process.stdout.write(
        JSON.stringify(
          {
            error: {
              code: err instanceof MaximoMediaError ? err.code : "cli_error",
              message: msg,
              ...(err instanceof MaximoMediaError && err.upgradeUrl ? { upgrade_url: err.upgradeUrl } : {}),
            },
          },
          null,
          2,
        ) + "\n",
      );
    } else {
      process.stderr.write(`Error: ${msg}\n`);
    }
    return code;
  }
}

// Execute when invoked as entrypoint (not when imported by unit tests)
const invokedPath = process.argv[1] || "";
if (invokedPath.endsWith("cli.mjs") || invokedPath.endsWith("maximo-media") || invokedPath.endsWith("cli.ts")) {
  runCli(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
