import { createHash } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ApiKeysService } from '../keys/api-keys.service.js';
import { parseCloudflareKey } from '../keys/key-slots.js';
import { DEFAULT_SETTINGS } from '../settings/settings.defaults.js';
import { COMPAT_PROVIDERS } from './openai-compat.provider.js';
import { type AiProviderId, MODEL_FIELD } from './provider-ids.js';

export interface CatalogModel {
  id: string;
  /** Known to cost nothing (OpenRouter publishes prices; elsewhere the whole provider is a free tier). */
  free?: boolean;
  /** Short facts used for the ranking, e.g. "120B · JSON mode · 131k context" (OpenRouter only). */
  info?: string;
}

interface RawModel {
  id: string;
  free?: boolean;
  json?: boolean;
  context?: number;
}

export interface ModelCatalog {
  provider: AiProviderId;
  /** The default model setting of the provider. */
  default: string;
  models: CatalogModel[];
}

const TIMEOUT_MS = 10_000;
const CACHE_MS = 10 * 60_000;
const MAX_MODELS = 300;

/** Models that cannot answer a chat with JSON (speech, images, embeddings, moderation...). */
const NOT_CHAT = /whisper|tts|orpheus|aqa|deep-research|antigravity|robotics|nano-banana|veo|imagen|lyria|transcri|audio|realtime|image|imagine|embed|moderation|guard|dall-e|sora|vision-exp|native-audio|-live|computer-use|search-preview|ocr/i;

type Fetch = typeof fetch;

const rows = (body: { data?: unknown[] }) => (Array.isArray(body.data) ? body.data : []) as Record<string, unknown>[];

/**
 * The model ids each provider offers, for the admin's model pickers: read from the provider's own /models list
 * with the saved key, filtered to chat models and cached for a few minutes. Never fails: an empty list just means
 * "type the id yourself".
 */
@Injectable()
export class ModelCatalogService {
  private readonly logger = new Logger(ModelCatalogService.name);
  private readonly cache = new Map<string, { at: number; models: CatalogModel[] }>();
  /** Overridable in tests. */
  fetchFn: Fetch = (input, init) => fetch(input, init);
  now: () => number = () => Date.now();

  constructor(private readonly keys: Pick<ApiKeysService, 'resolve'>) {}

  async catalog(provider: AiProviderId): Promise<ModelCatalog> {
    return { provider, default: DEFAULT_SETTINGS[MODEL_FIELD[provider]], models: await this.models(provider) };
  }

  private async models(provider: AiProviderId): Promise<CatalogModel[]> {
    const key = await this.keys.resolve(provider);
    if (!key) return [];
    // The key is part of the cache key (hashed), so a new key reads a fresh list.
    const cacheKey = `${provider}:${createHash('sha256').update(key).digest('hex').slice(0, 16)}`;
    const hit = this.cache.get(cacheKey);
    if (hit && this.now() - hit.at < CACHE_MS) return hit.models;
    try {
      const models = clean(provider, await this.list(provider, key));
      this.cache.set(cacheKey, { at: this.now(), models });
      return models;
    } catch (err) {
      this.logger.warn(`Listing ${provider} models failed (${err instanceof Error ? err.name : 'error'})`);
      return [];
    }
  }

  private async list(provider: AiProviderId, key: string): Promise<RawModel[]> {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const get = async (url: string, headers: Record<string, string>) => {
      const res = await this.fetchFn(url, { headers, signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as { data?: unknown[] };
    };
    switch (provider) {
      case 'openrouter':
        return rows(await get(`${COMPAT_PROVIDERS.openrouter.baseURL}/models`, { Authorization: `Bearer ${key}` })).map((m) => {
          const pricing = (m.pricing ?? {}) as Record<string, unknown>;
          const params = Array.isArray(m.supported_parameters) ? m.supported_parameters.map(String) : [];
          return {
            id: String(m.id),
            free: String(m.id).endsWith(':free') || (Number(pricing.prompt) === 0 && Number(pricing.completion) === 0),
            json: params.includes('response_format') || params.includes('structured_outputs'),
            context: typeof m.context_length === 'number' ? m.context_length : undefined,
          };
        });
      case 'cloudflare': {
        // Workers AI lists models outside its OpenAI-compatible path, per account; each row's `name` is the model id.
        const parts = parseCloudflareKey(key);
        if (!parts) throw new Error('malformed key');
        const body = (await get(
          `https://api.cloudflare.com/client/v4/accounts/${parts.accountId}/ai/models/search?task=${encodeURIComponent('Text Generation')}&per_page=200`,
          { Authorization: `Bearer ${parts.token}` },
        )) as { result?: unknown[] };
        return (Array.isArray(body.result) ? (body.result as Record<string, unknown>[]) : [])
          .filter((m) => typeof m.name === 'string')
          .map((m) => ({ id: String(m.name) }));
      }
      default:
        // Gemini lists ids as "models/<id>"; the OpenAI-compatible endpoint takes the bare id.
        return rows(await get(`${COMPAT_PROVIDERS[provider].baseURL.replace(/\/+$/, '')}/models`, { Authorization: `Bearer ${key}` })).map((m) => ({
          id: String(m.id).replace(/^models\//, ''),
        }));
    }
  }
}

/**
 * Size in billions of parameters as written in the id ("gemma-4-31b-it" -> 31; "...-235b-a22b" -> 235), the best
 * public hint of quality among open models. 0 when the id does not say.
 */
export function paramsB(id: string): number {
  const sizes = [...id.toLowerCase().matchAll(/(?:^|[^a-z0-9.])(\d+(?:\.\d+)?)b(?![a-z])/g)].map((m) => Number(m[1]));
  return sizes.length ? Math.max(...sizes) : 0;
}

/** Size for ranking: an id that does not say its size counts as a mid-size model, not as the smallest. */
const UNKNOWN_SIZE_B = 30;
function rankSize(id: string): number {
  return paramsB(id) || UNKNOWN_SIZE_B;
}

function contextLabel(tokens: number): string {
  return tokens >= 1_000_000 ? `${Math.round(tokens / 100_000) / 10}M` : `${Math.round(tokens / 1000)}k`;
}

/** OpenRouter ranking, best first: free, then JSON mode, then the largest, then the longest context. */
function rankOpenRouter(a: RawModel, b: RawModel): number {
  return (
    Number(b.free === true) - Number(a.free === true) ||
    Number(b.json === true) - Number(a.json === true) ||
    rankSize(b.id) - rankSize(a.id) ||
    (b.context ?? 0) - (a.context ?? 0) ||
    a.id.localeCompare(b.id)
  );
}

function infoOf(m: RawModel): string | undefined {
  const parts = [paramsB(m.id) ? `${paramsB(m.id)}B` : null, m.json ? 'JSON mode' : null, m.context ? `${contextLabel(m.context)} context` : null].filter(Boolean);
  return parts.length ? parts.join(' · ') : undefined;
}

/** Valid, chat-capable, unique ids; OpenRouter ranked best first, others alphabetical; capped. */
function clean(provider: AiProviderId, raw: RawModel[]): CatalogModel[] {
  const seen = new Set<string>();
  const valid: RawModel[] = [];
  for (const m of raw) {
    if (!/^@?[A-Za-z0-9._:-]+(\/[A-Za-z0-9._:-]+)*$/.test(m.id) || m.id.length > 100 || NOT_CHAT.test(m.id) || seen.has(m.id)) continue;
    seen.add(m.id);
    valid.push(m);
  }
  if (provider !== 'openrouter') return valid.map((m) => ({ id: m.id })).toSorted((a, b) => a.id.localeCompare(b.id)).slice(0, MAX_MODELS);
  return valid
    .toSorted(rankOpenRouter)
    .slice(0, MAX_MODELS)
    .map((m) => {
      const info = infoOf(m);
      return info ? { id: m.id, free: m.free === true, info } : { id: m.id, free: m.free === true };
    });
}
