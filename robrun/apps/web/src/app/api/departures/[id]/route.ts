import { getDeps } from '@/server/deps';
import { handleUpdateDeparture } from '@/server/handlers/departures';

export const dynamic = 'force-dynamic';
export const PATCH = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleUpdateDeparture(getDeps(), req, (await ctx.params).id);
