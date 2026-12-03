<p align="center">
  <a href="https://maximoai.co/media">
    <img src="https://media.maximoai.co/media/maximo-ai-icon-192.png" width="64" height="64" alt="Maximo Media">
  </a>
</p>

# Maximo Media

<p align="center">
  <a href="https://maximoai.co/media">
    <img src="https://media.maximoai.co/media/og-image.png?v=20261203" width="100%" alt="Maximo Media — Open media for humans and AI agents">
  </a>
</p>

**Maximo Media** is a licence-checked open library of images, video clips, music tracks, sound effects, and voice clips, refreshed nightly, with ready-made attribution credits, agent-ready interfaces (CLI, remote and local MCP, TypeScript and Python SDKs, Agent Skill), and optional pay-as-you-go AI generation for gaps.

- Website: <https://maximoai.co/media>
- REST API: <https://media.maximoai.co/v1> (OpenAPI 3.1: `openapi/openapi.json`)
- Remote MCP Server (Streamable HTTP + OAuth 2.1): `https://media.maximoai.co/mcp` (registry name: `co.maximoai/media`)

---

## Quick Start

### 1. CLI & Local Stdio MCP (`@maximoai/media`)

Requires Node.js 20 or later.

```bash
npm install -g @maximoai/media

# Search open-licence assets (defaults to No credit needed)
maximo-media search "orbital earth" --type image --limit 6
maximo-media search "ambient synth" --type music --json

# Lock selected assets into maximo-media.json, pull with SHA-256 checks, and build credits
maximo-media add <id1> <id2> --size 2400 -o public/media
maximo-media pull
maximo-media credits --format md > CREDITS.md

# Sign in with a Maximo account (OAuth PKCE) or API key
maximo-media login
maximo-media login --key "$MAXIMO_API_KEY"
```

### 2. Connect an MCP Host

#### Remote Streamable HTTP (recommended)

```json
{
  "mcpServers": {
    "maximo-media": {
      "type": "streamable-http",
      "url": "https://media.maximoai.co/mcp"
    }
  }
}
```

#### Local Stdio MCP (supports optional client-side BYOK connectors)

```json
{
  "mcpServers": {
    "maximo-media": {
      "command": "npx",
      "args": ["-y", "@maximoai/media", "mcp"],
      "env": {
        "MAXIMO_API_KEY": "optional_maximo_api_key"
      }
    }
  }
}
```

### 3. TypeScript SDK (`@maximoai/media-sdk`)

Zero-dependency ESM `fetch` client for Node.js, Bun, Deno, Cloudflare Workers, and browsers.

```ts
import { MaximoMediaClient } from "@maximoai/media-sdk";

const media = new MaximoMediaClient({ apiKey: process.env.MAXIMO_API_KEY });
const res = await media.search({ q: "mountain sunrise", type: "image", licence: "no_credit", limit: 5 });
const dl = await media.downloadAsset(res.items[0].id, "web_2400_avif");
console.log(dl.url, dl.credit);
```

### 4. Python SDK (`maximo-media`)

Typed sync (`MaximoMediaClient`) and async (`AsyncMaximoMediaClient`) clients built on `httpx`.

```python
from maximo_media import MaximoMediaClient

with MaximoMediaClient() as client:
    res = client.search(q="space launch", type="video", limit=5)
    dl = client.download_asset(res["items"][0]["id"])
    print(dl["url"], dl["credit"])
```

### 5. Agent Skill

Copy `skills/maximo-media/SKILL.md` into your agent's skills directory (portable `name` + `description` frontmatter).

---

## Bring-Your-Own-Key (BYOK) Connectors

In the open-source CLI and local stdio MCP mode, you can optionally query third-party stock platforms directly from your own machine using your own API keys:

| Flag | Environment Variable | Provider Terms & API Guidelines |
| --- | --- | --- |
| `--source unsplash` | `UNSPLASH_ACCESS_KEY` | [Unsplash API Terms](https://unsplash.com/api-terms) & [API Guidelines](https://help.unsplash.com/en/articles/2511245-unsplash-api-guidelines) |
| `--source pexels` | `PEXELS_API_KEY` | [Pexels Terms of Service](https://www.pexels.com/terms-of-service/) & [Pexels API Documentation](https://www.pexels.com/api/documentation/) |
| `--source pixabay` | `PIXABAY_API_KEY` | [Pixabay Terms of Service](https://pixabay.com/service/terms/) & [Pixabay API Docs](https://pixabay.com/api/docs/) |
| `--source coverr` | `COVERR_API_KEY` | [Coverr License & Terms](https://coverr.co/license) |

Requests made with BYOK flags go directly from your machine to the selected provider's API. Maximo Media servers never store, cache, proxy, or serve Unsplash, Pexels, Pixabay, or Coverr assets. Your usage is subject to each provider's terms, attribution requirements, and rate limits.

---

## Repository Layout

- `packages/cli/` — `@maximoai/media` single-file CLI and local stdio MCP server (`maximo-media`)
- `packages/sdk-ts/` — `@maximoai/media-sdk` TypeScript ESM SDK
- `python/` — `maximo-media` Python sync & async SDK
- `skills/maximo-media/` — Portable Agent Skill (`SKILL.md`)
- `openapi/` — OpenAPI 3.1 specification (`openapi.json`)
- `server.json` — Official MCP Registry descriptor (`co.maximoai/media`)
- `examples/` — Working examples for Remotion, Next.js, and Python MoviePy

## Exit Codes (CLI)

- `0` — Success
- `1` — General / network / server error
- `2` — Usage / invalid arguments
- `3` — Authentication / permission error
- `4` — Quota / rate limit exceeded (`429`)
- `5` — Payment required / insufficient wallet balance (`402`)

## Licence

MIT — Copyright (c) 2026 Maximo AI Ltd. See [LICENSE](./LICENSE) and [NOTICE](./NOTICE).
