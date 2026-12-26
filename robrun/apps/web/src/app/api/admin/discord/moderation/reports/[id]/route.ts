import { getDeps } from '@/server/deps';
import { handleModReportResolve } from '@/server/handlers/discord-center-extra';

export const dynamic = 'force-dynamic';
interface Ctx {
  params: Promise<{ id: string }>;
}
export const PATCH = async (req: Request, ctx: Ctx) => handleModReportResolve(getDeps(), req, (await ctx.params).id);
