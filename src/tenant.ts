import type { Prisma } from "./generated/prisma/client.js";
import { prisma } from "./db.js";

export type TenantTx = Prisma.TransactionClient;

/**
 * Runs `work` with app.account_id set for the duration of one transaction.
 *
 * Two details carry the whole thing:
 *
 * 1. It must be a transaction. The pg pool hands out connections to whoever
 *    asks, so a bare SET would leak the setting to the next unrelated request
 *    that happened to get the same connection.
 *
 * 2. The third argument to set_config is `is_local = true` — the SET LOCAL
 *    equivalent. The value is reverted when the transaction ends, so a
 *    connection going back to the pool carries no tenant identity with it.
 *
 * Get either wrong and it still works fine under a single request, then
 * cross-contaminates under load. scripts/hammer.ts is what catches that.
 */
export async function withAccount<T>(
  accountId: string,
  work: (tx: TenantTx) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.account_id', ${accountId}, true)`;
    return work(tx);
  });
}
