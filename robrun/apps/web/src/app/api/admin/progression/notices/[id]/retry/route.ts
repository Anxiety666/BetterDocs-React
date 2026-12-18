import { getDeps } from '@/server/deps';
import { handleAdminProgressionNoticeRetry } from '@/server/handlers/progression';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleAdminProgressionNoticeRetry(getDeps(), req, (await ctx.params).id);
