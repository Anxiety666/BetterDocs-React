import { getDeps } from '@/server/deps';
import { handleDeactivateGoal } from '@/server/handlers/automation';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  return handleDeactivateGoal(getDeps(), req, id);
};
