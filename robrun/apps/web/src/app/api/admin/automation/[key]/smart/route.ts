import { getDeps } from '@/server/deps';
import { handleSmartAction, handleSmartGet, handleSmartPut } from '@/server/handlers/smart-automation';

export const dynamic = 'force-dynamic';
interface Ctx {
  params: Promise<{ key: string }>;
}
const automationOf = async (ctx: Ctx) => (await ctx.params).key;
export const GET = async (req: Request, ctx: Ctx) => handleSmartGet(getDeps(), req, await automationOf(ctx));
export const PUT = async (req: Request, ctx: Ctx) => handleSmartPut(getDeps(), req, await automationOf(ctx));
export const POST = async (req: Request, ctx: Ctx) => handleSmartAction(getDeps(), req, await automationOf(ctx));
