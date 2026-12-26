import { getDeps } from '@/server/deps';
import { handleCenterMember } from '@/server/handlers/discord-center-extra';

export const dynamic = 'force-dynamic';
interface Ctx {
  params: Promise<{ uid: string }>;
}
export const GET = async (req: Request, ctx: Ctx) => handleCenterMember(getDeps(), req, (await ctx.params).uid);
