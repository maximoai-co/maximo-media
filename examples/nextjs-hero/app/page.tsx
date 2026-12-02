import { MaximoMediaClient } from "@maximoai/media-sdk";

const client = new MaximoMediaClient({
  apiKey: process.env.MAXIMO_API_KEY,
});

export default async function HeroPage() {
  const results = await client.search({
    q: "emerald mountain landscape",
    type: "image",
    licence: "no_credit",
    orientation: "landscape",
    min_width: 1920,
    limit: 1,
  });

  const pick = results.items[0];
  if (!pick) {
    return <main>No matching hero photo found.</main>;
  }

  const asset = await client.getAsset(pick.id);
  const heroSrc = asset.preview_url || asset.thumbnail_url || "";

  return (
    <main style={{ margin: 0, background: "#070b09", color: "#f3f7f4", minHeight: "100vh" }}>
      <figure style={{ margin: 0 }}>
        {heroSrc && (
          <img
            src={heroSrc}
            alt={asset.title}
            width={asset.width ?? 2400}
            height={asset.height ?? 1350}
            style={{ width: "100%", height: "70vh", objectFit: "cover", display: "block" }}
          />
        )}
        <figcaption style={{ padding: "16px 24px", fontSize: 13, color: "#9eb5a8" }}>
          {asset.licence.credit_required ? asset.credits.plain : `${asset.title} (${asset.licence.label})`}
        </figcaption>
      </figure>
    </main>
  );
}
