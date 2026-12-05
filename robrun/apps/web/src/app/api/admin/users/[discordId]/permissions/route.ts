import { getDeps } from '@/server/deps';
import { handleUserPermissions } from '@/server/handlers/admin';

export const dynamic = 'force-dynamic';
export const GET = async (req: Request, ctx: { params: Promise<{ discordId: string }> }) =>
  handleUserPermissions(getDeps(), req, (await ctx.params).discordId);
