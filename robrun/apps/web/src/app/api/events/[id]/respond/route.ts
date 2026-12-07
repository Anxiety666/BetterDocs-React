import { getDeps } from '@/server/deps';
import { handleRespondEvent } from '@/server/handlers/events';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleRespondEvent(getDeps(), req, (await ctx.params).id);
