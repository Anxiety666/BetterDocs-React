import { getDeps } from '@/server/deps';
import { handleUpdateCategory } from '@/server/handlers/treasury';

export const dynamic = 'force-dynamic';
export const PATCH = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleUpdateCategory(getDeps(), req, (await ctx.params).id);
