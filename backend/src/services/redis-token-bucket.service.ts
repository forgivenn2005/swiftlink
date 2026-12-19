import {
  rateLimitRedis
} from "../config/rate-limit-redis.js";

const LUA_SCRIPT = `
  local key = KEYS[1]
  local capacity = tonumber(ARGV[1])
  local rate = tonumber(ARGV[2])

  local scale = 60000
  local maxCredit = capacity * scale

  local time = redis.call('TIME')

  local now = tonumber(time[1]) * 1000
    + math.floor(tonumber(time[2]) / 1000)

  local state = redis.call(
    'HMGET', key, 'credit', 'updatedAt'
  )

  local credit = maxCredit
  local last = now

  if state[1] or state[2] then
    credit = tonumber(state[1])
    last = tonumber(state[2])

    if not credit or not last
      or credit < 0 or credit > maxCredit then
      return redis.error_reply('Invalid bucket state')
    end
  end

  now = math.max(now, last)

  local elapsed = math.min(
    now - last,
    math.ceil(maxCredit / rate)
  )

  credit = math.min(
    maxCredit,
    credit + elapsed * rate
  )

  local allowed = 0
  local retryAfter = 0

  if credit >= scale then
    credit = credit - scale
    allowed = 1
  else
    retryAfter = math.ceil(
      (scale - credit) / rate / 1000
    )
  end

  redis.call(
    'HSET', key,
    'credit', credit,
    'updatedAt', string.format('%.0f', now)
  )

  local ttl = math.ceil(maxCredit / rate) + 1000

  redis.call('PEXPIRE', key, ttl)

  return {
    allowed,
    math.floor(credit / scale),
    retryAfter
  }
`;

let pending = 0;

export class RedisTokenBucketLimiter {

  constructor(
    private readonly scope: string,
    private readonly capacity: number,
    private readonly ratePerMinute: number,
    private readonly client = rateLimitRedis
  ) {
    if (
      !Number.isSafeInteger(capacity) ||
      capacity < 1 || capacity > 1000000 ||
      !Number.isSafeInteger(ratePerMinute) ||
      ratePerMinute < 1 || ratePerMinute > 1000000
    ) {
      throw new Error("Invalid rate limit policy");
    }
  }

  keyFor(identity: string) {
    return `rl:v1:${this.scope}:${this.capacity}:${this.ratePerMinute}:${identity}`;
  }

  async consume(identity: string) {
    if (!this.client.isReady || pending >= 256) {
      throw new Error("Rate limiter unavailable");
    }

    pending++;

    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      const result = await Promise.race([
        Promise.resolve()
          .then(() => this.client.sendCommand([
            "EVAL",
            LUA_SCRIPT,
            "1",
            this.keyFor(identity),
            String(this.capacity),
            String(this.ratePerMinute)
          ]))
          .finally(() => pending--),

        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(new Error("Rate limiter timeout"));
          }, 250);
        })
      ]);

      if (!Array.isArray(result) || result.length !== 3) {
        throw new Error("Invalid Redis response");
      }

      const [allowed, remaining, retryAfterSeconds] =
        result.map(value => Number(value));

      if (
        ![0, 1].includes(allowed) ||
        !Number.isSafeInteger(remaining) ||
        !Number.isSafeInteger(retryAfterSeconds) ||
        remaining < 0 ||
        retryAfterSeconds < 0
      ) {
        throw new Error("Invalid rate limit result");
      }

      return {
        allowed: allowed === 1,
        remaining,
        retryAfterSeconds,
        overloaded: false
      };

    } finally {
      clearTimeout(timer);
    }
  }
}


export const distributedRedirectLimiter =
  new RedisTokenBucketLimiter("redirect", 50, 300);

export const distributedAuthLimiter =
  new RedisTokenBucketLimiter("auth-ip", 10, 10);

export const distributedLoginAccountLimiter =
  new RedisTokenBucketLimiter("login-account", 5, 5);

export const distributedCreateLimiter =
  new RedisTokenBucketLimiter("create-ip", 20, 60);

export const distributedGuestCreateLimiter =
  new RedisTokenBucketLimiter("create-guest", 5, 5);

export const distributedUserCreateLimiter =
  new RedisTokenBucketLimiter("create-user", 10, 30);

export const distributedManagementLimiter =
  new RedisTokenBucketLimiter("management-ip", 20, 60);