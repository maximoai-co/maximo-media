import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export interface CliConfig {
  apiKey?: string;
  apiUrl?: string;
  previewToken?: string;
}

export function configDirPath(): string {
  return process.env.MAXIMO_MEDIA_CONFIG_DIR || path.join(os.homedir(), ".config", "maximo-media");
}

export function configFilePath(): string {
  return path.join(configDirPath(), "config.json");
}

export function readConfig(): CliConfig {
  try {
    const raw = fs.readFileSync(configFilePath(), "utf8");
    const parsed = JSON.parse(raw) as CliConfig;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function writeConfig(cfg: CliConfig): void {
  const dir = configDirPath();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = configFilePath();
  fs.writeFileSync(file, JSON.stringify(cfg, null, 2) + "\n", { mode: 0o600 });
  fs.chmodSync(file, 0o600);
}

export function clearConfig(): void {
  try {
    fs.unlinkSync(configFilePath());
  } catch {
    // Already absent
  }
}

export function resolveRuntimeConfig(): { apiKey?: string; apiUrl: string; previewToken?: string } {
  const saved = readConfig();
  return {
    apiKey: process.env.MAXIMO_API_KEY?.trim() || saved.apiKey,
    apiUrl: (process.env.MAXIMO_MEDIA_API_URL?.trim() || saved.apiUrl || "https://media.maximoai.co").replace(/\/+$/, ""),
    previewToken: process.env.MAXIMO_MEDIA_PREVIEW_TOKEN?.trim() || saved.previewToken,
  };
}
