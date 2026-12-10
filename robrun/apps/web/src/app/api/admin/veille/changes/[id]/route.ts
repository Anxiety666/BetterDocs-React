import { getDeps } from '@/server/deps';
import { handleLiveReview } from '@/server/handlers/academy';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleLiveReview(getDeps(), req, (await ctx.params).id);
