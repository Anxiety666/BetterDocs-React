import { getDeps } from '@/server/deps';
import { handlePutAutomation } from '@/server/handlers/automation';

export const dynamic = 'force-dynamic';
export const PUT = async (req: Request, ctx: { params: Promise<{ key: string }> }) => {
  const { key } = await ctx.params;
  return handlePutAutomation(getDeps(), req, key);
};
