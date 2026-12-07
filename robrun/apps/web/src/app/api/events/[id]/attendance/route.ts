import { getDeps } from '@/server/deps';
import { handleAttendance } from '@/server/handlers/events';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleAttendance(getDeps(), req, (await ctx.params).id);
