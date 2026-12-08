import { getDeps } from '@/server/deps';
import { handleTestAutomation } from '@/server/handlers/automation';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request, ctx: { params: Promise<{ key: string }> }) => {
  const { key } = await ctx.params;
  return handleTestAutomation(getDeps(), req, key);
};
