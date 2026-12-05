import { getDeps } from '@/server/deps';
import { handleSetRolePermissions } from '@/server/handlers/admin';

export const dynamic = 'force-dynamic';
export const PUT = async (req: Request, ctx: { params: Promise<{ roleId: string }> }) =>
  handleSetRolePermissions(getDeps(), req, (await ctx.params).roleId);
