import { getDeps } from '@/server/deps';
import { handleMemberContributions, handleRecordContribution } from '@/server/handlers/contributions';

export const dynamic = 'force-dynamic';
export const GET = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleMemberContributions(getDeps(), req, (await ctx.params).id);
export const POST = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleRecordContribution(getDeps(), req, (await ctx.params).id);
