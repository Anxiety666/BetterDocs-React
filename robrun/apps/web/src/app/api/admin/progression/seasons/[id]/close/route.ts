import { getDeps } from '@/server/deps';
import { handleAdminProgressionSeasonClose } from '@/server/handlers/progression';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleAdminProgressionSeasonClose(getDeps(), req, (await ctx.params).id);
