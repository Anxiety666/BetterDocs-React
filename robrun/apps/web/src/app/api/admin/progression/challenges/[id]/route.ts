import { getDeps } from '@/server/deps';
import { handleAdminProgressionChallenge } from '@/server/handlers/progression';

export const dynamic = 'force-dynamic';
export const PUT = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleAdminProgressionChallenge(getDeps(), req, (await ctx.params).id);
