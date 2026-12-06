import { getDeps } from '@/server/deps';
import { handleCancelEntry } from '@/server/handlers/treasury';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleCancelEntry(getDeps(), req, (await ctx.params).id);
