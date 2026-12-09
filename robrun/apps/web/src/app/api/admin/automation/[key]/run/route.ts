import { getDeps } from '@/server/deps';
import { handleRunAutomationNow } from '@/server/handlers/automation';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request, ctx: { params: Promise<{ key: string }> }) => {
  const { key } = await ctx.params;
  return handleRunAutomationNow(getDeps(), req, key);
};
