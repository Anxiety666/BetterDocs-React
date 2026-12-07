import { getDeps } from '@/server/deps';
import { handleResolveWipe } from '@/server/handlers/sessions';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleResolveWipe(getDeps(), req, (await ctx.params).id);
