import { getDeps } from '@/server/deps';
import { handleSquadArchive, handleSquadSave } from '@/server/handlers/command';

export const dynamic = 'force-dynamic';
export const PUT = async (req: Request, ctx: { params: Promise<{ id: string }> }) => handleSquadSave(getDeps(), req, (await ctx.params).id);
export const DELETE = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleSquadArchive(getDeps(), req, (await ctx.params).id);
