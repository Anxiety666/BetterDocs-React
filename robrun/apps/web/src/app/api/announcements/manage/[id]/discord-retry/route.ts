import { getDeps } from '@/server/deps';
import { handleRetryDiscord } from '@/server/handlers/announcement-discord';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleRetryDiscord(getDeps(), req, (await ctx.params).id);
