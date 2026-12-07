import { getDeps } from '@/server/deps';
import { handleAdminExport } from '@/server/handlers/privacy';

export const dynamic = 'force-dynamic';
export const GET = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleAdminExport(getDeps(), req, (await ctx.params).id);
