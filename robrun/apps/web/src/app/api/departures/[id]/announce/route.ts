import { getDeps } from '@/server/deps';
import { handleAnnounceDeparture } from '@/server/handlers/departures';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleAnnounceDeparture(getDeps(), req, (await ctx.params).id);
