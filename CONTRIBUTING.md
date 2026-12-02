# Contributing to Maximo Media

Thank you for contributing to Maximo Media by **Maximo AI Ltd**.

## Development Setup

### TypeScript packages (CLI & SDK)

Requires Node.js >= 20 and pnpm >= 10:

```bash
pnpm install
pnpm typecheck
pnpm build
pnpm test
```

### Python SDK

Requires Python >= 3.10:

```bash
cd python
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
pytest
```

## Guidelines

- Keep all tests offline with mock HTTP servers or `httpx.MockTransport`. Never make paid API calls or live third-party requests in CI tests.
- Never commit secrets, API keys, or local `.env` files.
- Keep BYOK connectors strictly client-side (direct from user machine to provider API) with required provider attribution.
- Follow the MIT licence and copyright notices for Maximo AI Ltd.
