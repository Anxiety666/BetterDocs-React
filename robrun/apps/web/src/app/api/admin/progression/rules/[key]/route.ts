import { getDeps } from '@/server/deps';
import { handleAdminProgressionRule } from '@/server/handlers/progression';

export const dynamic = 'force-dynamic';
export const PUT = async (req: Request, ctx: { params: Promise<{ key: string }> }) =>
  handleAdminProgressionRule(getDeps(), req, (await ctx.params).key);
export const DELETE = async (req: Request, ctx: { params: Promise<{ key: string }> }) =>
  handleAdminProgressionRule(getDeps(), req, (await ctx.params).key);
