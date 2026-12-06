import { getDeps } from '@/server/deps';
import { handleGetMember } from '@/server/handlers/members';

export const dynamic = 'force-dynamic';
export const GET = async (req: Request, ctx: { params: Promise<{ id: string }> }) => handleGetMember(getDeps(), req, (await ctx.params).id);
