import { getDeps } from '@/server/deps';
import { handleCancelOwnRequest } from '@/server/handlers/privacy';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleCancelOwnRequest(getDeps(), req, (await ctx.params).id);
