import { getDeps } from '@/server/deps';
import { handleCenterPin } from '@/server/handlers/discord-center-extra';

export const dynamic = 'force-dynamic';
interface Ctx {
  params: Promise<{ id: string; mid: string }>;
}
export const PUT = async (req: Request, ctx: Ctx) => {
  const p = await ctx.params;
  return handleCenterPin(getDeps(), req, p.id, p.mid, true);
};
export const DELETE = async (req: Request, ctx: Ctx) => {
  const p = await ctx.params;
  return handleCenterPin(getDeps(), req, p.id, p.mid, false);
};
