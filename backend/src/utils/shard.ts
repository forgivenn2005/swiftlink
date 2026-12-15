export const SHARD_COUNT = 3;

export function getShardId(id: bigint): number {
  if (id < 0n) {
    throw new Error("Invalid ID");
  }

  return Number(id % BigInt(SHARD_COUNT));
}