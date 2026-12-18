import { getDeps } from '@/server/deps';
import { handleOperationPlanGet, handleOperationPlanSave } from '@/server/handlers/command';

export const dynamic = 'force-dynamic';
export const GET = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleOperationPlanGet(getDeps(), req, (await ctx.params).id);
export const PUT = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleOperationPlanSave(getDeps(), req, (await ctx.params).id);
