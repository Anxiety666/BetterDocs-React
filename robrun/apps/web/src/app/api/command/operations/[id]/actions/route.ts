import { getDeps } from '@/server/deps';
import { handleOperationAction } from '@/server/handlers/command';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleOperationAction(getDeps(), req, (await ctx.params).id);
