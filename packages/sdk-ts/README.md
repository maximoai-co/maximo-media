<p align="left">
  <a href="https://maximoai.co/media">
    <img src="https://media.maximoai.co/media/maximo-ai-icon-192.png" width="48" height="48" alt="Maximo Media">
  </a>
</p>

# @maximoai/media-sdk

Official zero-dependency TypeScript ESM SDK for [Maximo Media](https://maximoai.co/media). Works in Node.js 20+, Bun, Deno, Cloudflare Workers, and browsers.

```bash
npm install @maximoai/media-sdk
```

```ts
import { MaximoMediaClient } from "@maximoai/media-sdk";

const media = new MaximoMediaClient({ apiKey: process.env.MAXIMO_API_KEY });
const res = await media.search({ q: "orbital sunrise", type: "image", licence: "no_credit", limit: 5 });
const dl = await media.downloadAsset(res.items[0].id, "web_2400_avif");
console.log(dl.url, dl.credit);
```

MIT — Copyright (c) 2026 Maximo AI Ltd.
