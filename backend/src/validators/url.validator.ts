import { z } from "zod";

export function isValidDestination(input: string): boolean {
  try {
    if (input.length > 4096 || /[\x00-\x20\x7F]/.test(input)) {
      return false;
    }

    const url = new URL(input);

    return ["http:", "https:"].includes(url.protocol)
      && !url.username
      && !url.password
      && url.href.length <= 4096;

  } catch {
    return false;
  }
}

export const createUrlSchema = z.object({
  url: z.string()
    .min(1)
    .max(4096)
    .refine(isValidDestination, "Invalid destination URL")
    .transform(value => new URL(value).href),

  expiresAt: z.string().datetime({ offset: true }).optional()
}).strict();