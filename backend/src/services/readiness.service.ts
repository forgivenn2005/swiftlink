import { pools } from "../config/database.js";
import { redis } from "../config/redis.js";

async function checkDatabase(index: number) {
  try {
    await pools[index].query("SELECT 1");
    return true;
  } catch {
    return false;
  }
}

async function checkRedis() {
  if (!redis.isReady) return false;

  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    return await Promise.race([
      redis.ping().then(result => result === "PONG"),
      new Promise<boolean>(resolve => {
        timer = setTimeout(() => resolve(false), 2000);
      })
    ]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkReadiness() {
  const [shard0, shard1, shard2, cache] = await Promise.all([
    checkDatabase(0),
    checkDatabase(1),
    checkDatabase(2),
    checkRedis()
  ]);

  return {
    ready: shard0 && shard1 && shard2 && cache,
    checks: {
      shard0,
      shard1,
      shard2,
      redis: cache
    }
  };
}