import { getDeps } from '@/server/deps';
import { handleWaiverAction } from '@/server/handlers/automation';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request, ctx: { params: Promise<{ key: string; id: string }> }) => {
  const { key, id } = await ctx.params;
  return handleWaiverAction(getDeps(), req, key, id);
};
