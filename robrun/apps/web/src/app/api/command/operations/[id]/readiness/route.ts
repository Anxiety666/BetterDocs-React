import { getDeps } from '@/server/deps';
import { handleTeamReadiness } from '@/server/handlers/command';

export const dynamic = 'force-dynamic';
export const GET = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleTeamReadiness(getDeps(), req, (await ctx.params).id);
