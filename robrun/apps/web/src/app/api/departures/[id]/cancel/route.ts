import { getDeps } from '@/server/deps';
import { handleCancelDeparture } from '@/server/handlers/departures';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleCancelDeparture(getDeps(), req, (await ctx.params).id);
