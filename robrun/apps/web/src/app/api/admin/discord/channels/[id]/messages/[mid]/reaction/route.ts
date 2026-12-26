import { getDeps } from '@/server/deps';
import { handleCenterReaction } from '@/server/handlers/discord-center-extra';

export const dynamic = 'force-dynamic';
interface Ctx {
  params: Promise<{ id: string; mid: string }>;
}
export const POST = async (req: Request, ctx: Ctx) => {
  const p = await ctx.params;
  return handleCenterReaction(getDeps(), req, p.id, p.mid);
};
