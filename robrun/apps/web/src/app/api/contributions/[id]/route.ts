import { getDeps } from '@/server/deps';
import { handleCorrectContribution } from '@/server/handlers/contributions';

export const dynamic = 'force-dynamic';
export const PATCH = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleCorrectContribution(getDeps(), req, (await ctx.params).id);
