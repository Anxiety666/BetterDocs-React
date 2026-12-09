import { getDeps } from '@/server/deps';
import { handlePreviewAutomation, handlePreviewCustomAutomation } from '@/server/handlers/automation';

export const dynamic = 'force-dynamic';
export const GET = async (req: Request, ctx: { params: Promise<{ key: string }> }) => {
  const { key } = await ctx.params;
  return handlePreviewAutomation(getDeps(), req, key);
};
export const POST = async (req: Request, ctx: { params: Promise<{ key: string }> }) => {
  const { key } = await ctx.params;
  return handlePreviewCustomAutomation(getDeps(), req, key);
};
