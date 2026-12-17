import process from "node:process";
import { performance } from "node:perf_hooks";
const url = process.argv[2];

if (!url) {
  throw new Error("Provide a short URL");
}

const N = 500;
const times: number[] = [];
let hits = 0;

async function redirectRequest() {
  const start = performance.now();

  const res = await fetch(url, {
    redirect: "manual"
  });

  await res.arrayBuffer();

  if (res.status !== 302) {
    throw new Error(`Unexpected status: ${res.status}`);
  }

  return {
    duration: performance.now() - start,
    cache: res.headers.get("X-Cache")
  };
}

// Warm-up
for (let i = 0; i < 20; i++) {
  await redirectRequest();
}

for (let i = 0; i < N; i++) {
  const result = await redirectRequest();

  times.push(result.duration);

  if (result.cache === "HIT") hits++;
}

times.sort((a, b) => a - b);

const avg = times.reduce((a, b) => a + b, 0) / N;

console.log({
  requests: N,
  avgMs: avg.toFixed(2),
  p50Ms: times[Math.ceil(N * 0.50) - 1].toFixed(2),
  p95Ms: times[Math.ceil(N * 0.95) - 1].toFixed(2),
  p99Ms: times[Math.ceil(N * 0.99) - 1].toFixed(2),
  cacheHitRate: `${(hits / N * 100).toFixed(2)}%`
});