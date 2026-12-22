import { kvs } from '@forge/kvs';

/** Minimal storage seam (Forge KVS in production, a Map in tests). Values must stay under 240 KiB. */
export interface Store {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
}

export const kvStore: Store = {
  get: <T>(key: string) => kvs.get<T>(key) as Promise<T | undefined>,
  set: async (key, value) => { await kvs.set(key, value as never); },
};

export function memoryStore(): Store & { dump(): Record<string, unknown> } {
  const m = new Map<string, unknown>();
  return {
    async get<T>(k: string) { const v = m.get(k); return v === undefined ? undefined : (JSON.parse(JSON.stringify(v)) as T); },
    async set(k, v) { m.set(k, JSON.parse(JSON.stringify(v))); },
    dump: () => Object.fromEntries(m),
  };
}
