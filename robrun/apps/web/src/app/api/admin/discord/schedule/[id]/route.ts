import { getDeps } from '@/server/deps';
import { handleScheduleCancel } from '@/server/handlers/discord-center-extra';

export const dynamic = 'force-dynamic';
interface Ctx {
  params: Promise<{ id: string }>;
}
export const DELETE = async (req: Request, ctx: Ctx) => handleScheduleCancel(getDeps(), req, (await ctx.params).id);
