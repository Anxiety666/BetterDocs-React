import { getDeps } from '@/server/deps';
import { handleAdminProgressionReverse } from '@/server/handlers/progression';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleAdminProgressionReverse(getDeps(), req, (await ctx.params).id);
