import { getDeps } from '@/server/deps';
import { handleCenterPreview } from '@/server/handlers/discord-center';

export const dynamic = 'force-dynamic';
interface Ctx {
  params: Promise<{ id: string }>;
}
export const POST = async (req: Request, ctx: Ctx) => handleCenterPreview(getDeps(), req, (await ctx.params).id);
