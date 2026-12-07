import { getDeps } from '@/server/deps';
import { handleGetEvent, handleUpdateEvent } from '@/server/handlers/events';

export const dynamic = 'force-dynamic';
export const GET = async (req: Request, ctx: { params: Promise<{ id: string }> }) => handleGetEvent(getDeps(), req, (await ctx.params).id);
export const PATCH = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleUpdateEvent(getDeps(), req, (await ctx.params).id);
