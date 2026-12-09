import { getDeps } from '@/server/deps';
import { handleWaiverAction } from '@/server/handlers/automation';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request, ctx: { params: Promise<{ key: string }> }) => {
  const { key } = await ctx.params;
  return handleWaiverAction(getDeps(), req, key, null);
};
