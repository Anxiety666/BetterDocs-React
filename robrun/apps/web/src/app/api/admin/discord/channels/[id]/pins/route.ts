import { getDeps } from '@/server/deps';
import { handleCenterPins } from '@/server/handlers/discord-center-extra';

export const dynamic = 'force-dynamic';
interface Ctx {
  params: Promise<{ id: string }>;
}
export const GET = async (req: Request, ctx: Ctx) => handleCenterPins(getDeps(), req, (await ctx.params).id);
