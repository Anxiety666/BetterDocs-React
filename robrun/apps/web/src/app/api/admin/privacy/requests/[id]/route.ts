import { getDeps } from '@/server/deps';
import { handleAdminAction } from '@/server/handlers/privacy';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleAdminAction(getDeps(), req, (await ctx.params).id);
