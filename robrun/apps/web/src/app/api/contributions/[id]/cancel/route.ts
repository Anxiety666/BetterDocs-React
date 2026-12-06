import { getDeps } from '@/server/deps';
import { handleCancelContribution } from '@/server/handlers/contributions';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleCancelContribution(getDeps(), req, (await ctx.params).id);
