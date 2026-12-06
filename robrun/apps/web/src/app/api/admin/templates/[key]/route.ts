import { getDeps } from '@/server/deps';
import { handleUpdateTemplate } from '@/server/handlers/templates';

export const dynamic = 'force-dynamic';
export const PUT = async (req: Request, ctx: { params: Promise<{ key: string }> }) =>
  handleUpdateTemplate(getDeps(), req, (await ctx.params).key);
