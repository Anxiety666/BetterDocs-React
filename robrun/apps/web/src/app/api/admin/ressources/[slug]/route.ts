import { getDeps } from '@/server/deps';
import { handleAssetAction } from '@/server/handlers/assets';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request, ctx: { params: Promise<{ slug: string }> }) =>
  handleAssetAction(getDeps(), req, (await ctx.params).slug);
