import { getDeps } from '@/server/deps';
import { handleMissionDetail, handleMissionUpdate } from '@/server/handlers/command';

export const dynamic = 'force-dynamic';
export const GET = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleMissionDetail(getDeps(), req, (await ctx.params).id);
export const PATCH = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleMissionUpdate(getDeps(), req, (await ctx.params).id);
