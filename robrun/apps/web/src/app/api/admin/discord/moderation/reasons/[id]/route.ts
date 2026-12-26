import { getDeps } from '@/server/deps';
import { handleModReasonToggle } from '@/server/handlers/discord-center-extra';

export const dynamic = 'force-dynamic';
interface Ctx {
  params: Promise<{ id: string }>;
}
export const PATCH = async (req: Request, ctx: Ctx) => handleModReasonToggle(getDeps(), req, (await ctx.params).id);
