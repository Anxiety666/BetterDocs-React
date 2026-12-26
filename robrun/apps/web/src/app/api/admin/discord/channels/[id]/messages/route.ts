import { getDeps } from '@/server/deps';
import { handleCenterMessages, handleCenterSend } from '@/server/handlers/discord-center';

export const dynamic = 'force-dynamic';
interface Ctx {
  params: Promise<{ id: string }>;
}
export const GET = async (req: Request, ctx: Ctx) => handleCenterMessages(getDeps(), req, (await ctx.params).id);
export const POST = async (req: Request, ctx: Ctx) => handleCenterSend(getDeps(), req, (await ctx.params).id);
