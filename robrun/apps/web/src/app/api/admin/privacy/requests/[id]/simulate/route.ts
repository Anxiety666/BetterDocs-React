import { getDeps } from '@/server/deps';
import { handleAdminSimulate } from '@/server/handlers/privacy';

export const dynamic = 'force-dynamic';
export const GET = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleAdminSimulate(getDeps(), req, (await ctx.params).id);
