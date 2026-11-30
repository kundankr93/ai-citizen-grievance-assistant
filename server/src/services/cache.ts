import { createClient, type RedisClientType } from 'redis';

const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
export const redisClient = createClient({ url: redisUrl });
redisClient.on('error', (error) => console.error('Redis error:', error.message));

// A generation counter prevents an in-flight database read from repopulating
// the cache after a write has invalidated it.
const CACHE_GENERATION_KEY = 'cc:cache:generation';
let connected = false;
export async function connectRedis() {
  if (connected || redisClient.isOpen) return;
  try { await redisClient.connect(); connected = true; console.log('Redis cache connected'); }
  catch (error) { console.warn('Redis unavailable; caching disabled until connection is available:', error instanceof Error ? error.message : error); }
}
export async function closeRedis() { if (redisClient.isOpen) await redisClient.quit().catch(() => undefined); connected = false; }
export async function cacheGet<T>(key: string): Promise<T | null> {
  if (!redisClient.isReady) return null;
  try { const value = await redisClient.get(key); return value ? JSON.parse(value) as T : null; } catch { return null; }
}
export async function cacheSet(key: string, value: unknown, ttlSeconds: number) {
  if (!redisClient.isReady) return;
  try { await redisClient.set(key, JSON.stringify(value), { EX: ttlSeconds }); } catch (error) { console.warn('Cache write failed:', error instanceof Error ? error.message : error); }
}
export async function invalidateCache(prefixes: string[]) {
  if (!redisClient.isReady) return;
  try {
    // Increment first: any concurrent loader holding the old generation will
    // refuse to write its result after this invalidation.
    await redisClient.incr(CACHE_GENERATION_KEY);
    for (const prefix of prefixes) {
      const keys: string[] = [];
      for await (const key of redisClient.scanIterator({ MATCH: `${prefix}*`, COUNT: 100 })) {
        if (typeof key === 'string') keys.push(key);
        else if (Array.isArray(key)) keys.push(...key);
      }
      if (keys.length) await redisClient.del(keys);
    }
  } catch (error) { console.warn('Cache invalidation failed:', error instanceof Error ? error.message : error); }
}
export async function cacheAside<T>(key: string, ttlSeconds: number, loader: () => Promise<T>): Promise<T> {
  if (!redisClient.isReady) return loader();
  let generation = '0';
  try {
    generation = (await redisClient.get(CACHE_GENERATION_KEY)) ?? '0';
    if (generation === '0') {
      // Initialize the generation key so the Lua compare-and-set can succeed.
      await redisClient.set(CACHE_GENERATION_KEY, '0', { NX: true });
      generation = (await redisClient.get(CACHE_GENERATION_KEY)) ?? '0';
    }
  } catch { return loader(); }
  const cached = await cacheGet<T>(key);
  if (cached !== null) return cached;
  const value = await loader();
  if (redisClient.isReady) {
    try {
      // Compare-and-set atomically: invalidation cannot interleave between the
      // generation check and the cache write.
      await redisClient.eval(
        `if redis.call('GET', KEYS[1]) == ARGV[1] then redis.call('SET', KEYS[2], ARGV[2], 'EX', ARGV[3]); return 1 else return 0 end`,
        { keys: [CACHE_GENERATION_KEY, key], arguments: [generation, JSON.stringify(value), String(ttlSeconds)] }
      );
    } catch { /* Cache failure must not affect the response. */ }
  }
  return value;
}
