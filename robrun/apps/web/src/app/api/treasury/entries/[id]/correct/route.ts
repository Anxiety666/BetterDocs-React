import { getDeps } from '@/server/deps';
import { handleCorrectEntry } from '@/server/handlers/treasury';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleCorrectEntry(getDeps(), req, (await ctx.params).id);
