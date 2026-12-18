import { getDeps } from '@/server/deps';
import { handleProgressionMember } from '@/server/handlers/progression';

export const dynamic = 'force-dynamic';
export const GET = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleProgressionMember(getDeps(), req, (await ctx.params).id);
