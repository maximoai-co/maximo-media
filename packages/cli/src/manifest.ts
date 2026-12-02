import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export interface ManifestAssetEntry {
  id: string;
  rendition: string;
  filename: string;
  sha256: string | null;
  bytes: number | null;
  mime: string;
  licence: string;
  credit_required: boolean;
  credit: string;
  added_at: string;
}

export interface MediaManifest {
  version: 1;
  output_dir: string;
  assets: ManifestAssetEntry[];
}

export const MANIFEST_FILENAME = "maximo-media.json";

export function readManifest(cwd = process.cwd()): MediaManifest {
  const file = path.join(cwd, MANIFEST_FILENAME);
  if (!fs.existsSync(file)) {
    return { version: 1, output_dir: "media", assets: [] };
  }
  const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as MediaManifest;
  return {
    version: 1,
    output_dir: parsed.output_dir || "media",
    assets: Array.isArray(parsed.assets) ? parsed.assets : [],
  };
}

export function writeManifest(manifest: MediaManifest, cwd = process.cwd()): string {
  const file = path.join(cwd, MANIFEST_FILENAME);
  fs.writeFileSync(file, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  return file;
}

export function upsertManifestEntry(manifest: MediaManifest, entry: ManifestAssetEntry): MediaManifest {
  const filtered = manifest.assets.filter((a) => !(a.id === entry.id && a.rendition === entry.rendition));
  return { ...manifest, assets: [...filtered, entry] };
}

export function sha256File(filePath: string): string {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash("sha256").update(buf).digest("hex");
}
