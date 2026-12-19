import { getDeps } from '@/server/deps';
import { handleAdminIdentityCosmetic } from '@/server/handlers/identity';

export const dynamic = 'force-dynamic';
export const PUT = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleAdminIdentityCosmetic(getDeps(), req, decodeURIComponent((await ctx.params).id));
