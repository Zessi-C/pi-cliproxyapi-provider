import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { DEFAULT_CONFIG, loadConfig, resolveStartupApiKey } from "../src/config.ts";
import { ProviderCatalog } from "../src/catalog.ts";
import { ProviderRuntime } from "../src/runtime.ts";
import { buildProviderRegistration } from "../src/registration.ts";
import { buildUnavailableProviderModels } from "../src/provider.ts";
import { registerCliproxyapiCommand } from "../src/commands.ts";
import { loadProviderSettings } from "../src/settings.ts";
import { registerCodexCompatiblePayloadAdapter } from "../src/codex-compat.ts";
import { registerGatewayTelemetry } from "../src/gateway-telemetry.ts";

const extensionDir = dirname(fileURLToPath(import.meta.url));
const packageRoot = dirname(extensionDir);
const bundledModelsDevPath = join(packageRoot, "data", "models-dev-fallback.json");
const CPA_AUTO_REFRESH_TTL_MS = 5 * 60 * 1000;
const MODELS_DEV_AUTO_REFRESH_TTL_MS = 24 * 60 * 60 * 1000;

export default async function (pi: ExtensionAPI) {
  let config = DEFAULT_CONFIG;
  let runtime: ProviderRuntime | undefined;
  let catalog: ProviderCatalog | undefined;
  try {
    const cwd = process.cwd();
    config = loadConfig(cwd);
    const settings = loadProviderSettings(cwd);
    const nextCatalog = new ProviderCatalog({
      config,
      gpt56ContextWindow: settings.gpt56ContextWindow,
      bundledModelsDevPath,
    });
    const nextRuntime = new ProviderRuntime({ pi, config, catalog: nextCatalog });
    const snapshot = await nextRuntime.start();
    if (process.env.PI_OFFLINE === undefined) {
      const now = Date.now();
      const apiKey = resolveStartupApiKey(config);
      const canFetchModels = !(config.authRequired && config.authHeader) || Boolean(apiKey);
      const modelsStale = canFetchModels && (
        snapshot.cpaUpdatedAt === undefined || now - snapshot.cpaUpdatedAt > CPA_AUTO_REFRESH_TTL_MS
      );
      const metadataStale = config.modelsDevEnabled && (
        snapshot.metadataUpdatedAt === undefined || now - snapshot.metadataUpdatedAt > MODELS_DEV_AUTO_REFRESH_TTL_MS
      );
      if (modelsStale || metadataStale) {
        const target = modelsStale && metadataStale ? "all" : modelsStale ? "models" : "metadata";
        await nextRuntime.refresh(target, "background", async () => apiKey);
      }
    }
    catalog = nextCatalog;
    runtime = nextRuntime;
  } catch (error) {
    pi.registerProvider(config.providerName, buildProviderRegistration(config, buildUnavailableProviderModels()).config);
    console.warn(`[pi-cliproxyapi-provider] registered placeholder provider after startup failure: ${error instanceof Error ? error.message : String(error)}`);
  }
  registerCodexCompatiblePayloadAdapter(pi, config.providerName);
  registerCliproxyapiCommand(pi, runtime, catalog);
  registerGatewayTelemetry(pi as never);
}


export { registerGatewayTelemetry } from "../src/gateway-telemetry.ts";
