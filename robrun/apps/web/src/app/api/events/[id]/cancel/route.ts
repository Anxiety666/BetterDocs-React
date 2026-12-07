import { getDeps } from '@/server/deps';
import { handleCancelEvent } from '@/server/handlers/events';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleCancelEvent(getDeps(), req, (await ctx.params).id);
