import { generateId } from "../src/services/id-generator.service.js";
import { RangeIdGenerator } from "../src/services/range-id-generator.service.js";
import { pools } from "../src/config/database.js";

const N = 1000;

async function benchmark(
  name: string,
  fn: () => Promise<bigint>
) {
  const ids = new Set<bigint>();
  const start = performance.now();

  for (let i = 0; i < N; i++) {
    ids.add(await fn());
  }

  const elapsed = performance.now() - start;

  console.log({
    method: name,
    generated: N,
    unique: ids.size,
    timeMs: elapsed.toFixed(2),
    idsPerSecond: (N * 1000 / elapsed).toFixed(2)
  });
}

try {
  await pools[0].query("SELECT 1");

  const generator = new RangeIdGenerator(1000n);

  await benchmark("Atomic Counter", generateId);

  await benchmark(
    "Range Allocation",
    () => generator.generateId()
  );
} finally {
  await Promise.all(pools.map(pool => pool.end()));
}