import { generateRangeId } from
  "./range-id-generator.service.js";

import { encodeBase62 } from "../utils/base62.js";
import { getShardId } from "../utils/shard.js";

export async function generateShortCode() {
  const id = await generateRangeId();

  return {
    id,
    shortCode: encodeBase62(id),
    shardId: getShardId(id)
  };
}