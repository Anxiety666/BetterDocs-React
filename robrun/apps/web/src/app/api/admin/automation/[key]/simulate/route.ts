import { getDeps } from '@/server/deps';
import { handleSimulateAutomation } from '@/server/handlers/automation';

export const dynamic = 'force-dynamic';
export const GET = async (req: Request, ctx: { params: Promise<{ key: string }> }) => {
  const { key } = await ctx.params;
  return handleSimulateAutomation(getDeps(), req, key);
};
