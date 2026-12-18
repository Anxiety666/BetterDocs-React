import { getDeps } from '@/server/deps';
import { handleAdminProgressionHistoryRevert } from '@/server/handlers/progression';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request, ctx: { params: Promise<{ batch: string }> }) =>
  handleAdminProgressionHistoryRevert(getDeps(), req, (await ctx.params).batch);
