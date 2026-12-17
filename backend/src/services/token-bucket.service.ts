import { performance } from "node:perf_hooks";

type Bucket = {
  tokens: number;
  updatedAt: number;
};

export class TokenBucketLimiter {
  private buckets = new Map<string, Bucket>();
  private nextSweep = 0;

  constructor(
    private readonly capacity: number,
    private readonly refillPerSecond: number,
    private readonly maxBuckets = 10000,
    private readonly now = () => performance.now()
  ) {
    if (
      !Number.isSafeInteger(capacity) ||
      capacity < 1 ||
      !Number.isFinite(refillPerSecond) ||
      refillPerSecond <= 0 ||
      !Number.isSafeInteger(maxBuckets) ||
      maxBuckets < 1
    ) {
      throw new Error("Invalid rate limiter configuration");
    }
  }

  private sweep(now: number) {
    if (now < this.nextSweep) return;

    this.nextSweep = now + 60000;

    for (const [key, bucket] of this.buckets) {
      const elapsed = (now - bucket.updatedAt) / 1000;

      if (
        bucket.tokens + elapsed * this.refillPerSecond
          >= this.capacity
      ) {
        this.buckets.delete(key);
      }
    }
  }

  consume(key: string) {
    const now = this.now();

    let bucket = this.buckets.get(key);

    if (!bucket) {
      this.sweep(now);

      if (this.buckets.size >= this.maxBuckets) {
        return {
          allowed: false,
          overloaded: true,
          remaining: 0,
          retryAfterSeconds: 60
        };
      }

      bucket = {
        tokens: this.capacity,
        updatedAt: now
      };

      this.buckets.set(key, bucket);
    }

    const elapsed =
      Math.max(0, now - bucket.updatedAt) / 1000;

    bucket.tokens = Math.min(
      this.capacity,
      bucket.tokens + elapsed * this.refillPerSecond
    );

    bucket.updatedAt = now;

    if (bucket.tokens >= 1) {
      bucket.tokens--;

      return {
        allowed: true,
        overloaded: false,
        remaining: Math.floor(bucket.tokens),
        retryAfterSeconds: 0
      };
    }

    return {
      allowed: false,
      overloaded: false,
      remaining: 0,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil(
          (1 - bucket.tokens) / this.refillPerSecond
        )
      )
    };
  }

  clear() {
    this.buckets.clear();
    this.nextSweep = 0;
  }
}