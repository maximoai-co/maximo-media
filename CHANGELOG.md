# Changelog

All notable changes to the Maximo Media CLI, SDKs, Agent Skill, and MCP Registry manifest are documented here.

## [0.1.0] - 2026-12-02

### Added
- `@maximoai/media` single-file CLI (`maximo-media`) with 17 commands, `maximo-media.json` SHA-256 lockfile, OAuth PKCE & API-key login, non-TTY safe exit codes (`0/1/2/3/4/5`), local stdio MCP mode, and client-side BYOK connectors (Unsplash, Pexels, Pixabay, Coverr).
- `@maximoai/media-sdk` zero-dependency TypeScript ESM `fetch` SDK.
- `maximo-media` typed synchronous and asynchronous Python SDK built on `httpx`.
- `skills/maximo-media/SKILL.md` portable Agent Skill.
- `server.json` official MCP Registry manifest (`co.maximoai/media`) and `openapi/openapi.json` OpenAPI 3.1 specification.
- End-to-end examples for Remotion b-roll + score, Next.js hero image with credits, and Python MoviePy.
