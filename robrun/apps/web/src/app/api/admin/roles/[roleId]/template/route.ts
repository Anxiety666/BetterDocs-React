import { getDeps } from '@/server/deps';
import { handleApplyTemplate } from '@/server/handlers/templates';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request, ctx: { params: Promise<{ roleId: string }> }) =>
  handleApplyTemplate(getDeps(), req, (await ctx.params).roleId);
