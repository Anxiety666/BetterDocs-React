import { getDeps } from '@/server/deps';
import { handleWaiverRevoke } from '@/server/handlers/automation';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request, ctx: { params: Promise<{ key: string; id: string }> }) => {
  const { key, id } = await ctx.params;
  return handleWaiverRevoke(getDeps(), req, key, id);
};
