import { getDeps } from '@/server/deps';
import { handleSmartPreview } from '@/server/handlers/smart-automation';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request, ctx: { params: Promise<{ key: string }> }) =>
  handleSmartPreview(getDeps(), req, (await ctx.params).key);
