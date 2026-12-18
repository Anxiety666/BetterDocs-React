import { getDeps } from '@/server/deps';
import { handleAdminProgressionGoal } from '@/server/handlers/progression';

export const dynamic = 'force-dynamic';
export const PUT = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleAdminProgressionGoal(getDeps(), req, (await ctx.params).id);
