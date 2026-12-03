<p align="left">
  <a href="https://maximoai.co/media">
    <img src="https://media.maximoai.co/media/maximo-ai-icon-192.png" width="48" height="48" alt="Maximo Media">
  </a>
</p>

# maximo-media (Python SDK)

Official synchronous and asynchronous Python client for [Maximo Media](https://maximoai.co/media) — a licence-checked open library of images, video clips, music, sound effects, and voice clips, with ready-made attribution credits and optional pay-as-you-go generation.

## Install

```bash
pip install maximo-media
```

## Quick start (sync)

```python
import os
from maximo_media import MaximoMediaClient

with MaximoMediaClient(api_key=os.environ.get("MAXIMO_API_KEY")) as client:
    results = client.search(q="orbital sunrise", type="image", limit=5)
    for item in results["items"]:
        print(item["id"], item["title"], item["licence"]["label"])

    dl = client.download_asset(results["items"][0]["id"])
    print("Signed URL:", dl["url"])
    print("Credit:", dl["credit"])
```

## Quick start (async)

```python
import asyncio
import os
from maximo_media import AsyncMaximoMediaClient

async def main() -> None:
    async with AsyncMaximoMediaClient(api_key=os.environ.get("MAXIMO_API_KEY")) as client:
        results = await client.search(q="ambient synth", type="music", licence="no_credit", limit=5)
        ids = [it["id"] for it in results["items"]]
        if ids:
            credits_doc = await client.get_credits(ids, fmt="markdown")
            print(credits_doc["credit_block"])

asyncio.run(main())
```

## License

MIT — Copyright (c) 2026 Maximo AI Ltd.
