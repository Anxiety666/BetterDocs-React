import { getDeps } from '@/server/deps';
import { handleMissionComment } from '@/server/handlers/command';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleMissionComment(getDeps(), req, (await ctx.params).id);
