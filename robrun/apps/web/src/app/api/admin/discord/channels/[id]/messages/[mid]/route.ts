import { getDeps } from '@/server/deps';
import { handleCenterDelete, handleCenterEdit } from '@/server/handlers/discord-center';

export const dynamic = 'force-dynamic';
interface Ctx {
  params: Promise<{ id: string; mid: string }>;
}
export const PATCH = async (req: Request, ctx: Ctx) => {
  const p = await ctx.params;
  return handleCenterEdit(getDeps(), req, p.id, p.mid);
};
export const DELETE = async (req: Request, ctx: Ctx) => {
  const p = await ctx.params;
  return handleCenterDelete(getDeps(), req, p.id, p.mid);
};
