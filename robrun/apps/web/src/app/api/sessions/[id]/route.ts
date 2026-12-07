import { getDeps } from '@/server/deps';
import { handleGetSession } from '@/server/handlers/sessions';

export const dynamic = 'force-dynamic';
export const GET = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleGetSession(getDeps(), req, (await ctx.params).id);
