import { getDeps } from '@/server/deps';
import { handleAcademyComplete, handleAcademyModule } from '@/server/handlers/academy';

export const dynamic = 'force-dynamic';
export const GET = async (req: Request, ctx: { params: Promise<{ slug: string }> }) =>
  handleAcademyModule(getDeps(), req, (await ctx.params).slug);
export const POST = async (req: Request, ctx: { params: Promise<{ slug: string }> }) =>
  handleAcademyComplete(getDeps(), req, (await ctx.params).slug);
