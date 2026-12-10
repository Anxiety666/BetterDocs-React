import { getDeps } from '@/server/deps';
import { handleAdminReviewContribution } from '@/server/handlers/academy';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleAdminReviewContribution(getDeps(), req, (await ctx.params).id);
