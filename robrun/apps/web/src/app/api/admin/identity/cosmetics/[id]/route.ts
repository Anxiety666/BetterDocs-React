import { getDeps } from '@/server/deps';
import { handleAdminIdentityCosmetic } from '@/server/handlers/identity';

export const dynamic = 'force-dynamic';
export const PUT = async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  let id: string;
  try {
    id = decodeURIComponent((await ctx.params).id);
  } catch {
    id = '';
  }
  return handleAdminIdentityCosmetic(getDeps(), req, id);
};
