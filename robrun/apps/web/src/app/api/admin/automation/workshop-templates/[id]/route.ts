import { getDeps } from '@/server/deps';
import { handleWorkshopTemplateDelete } from '@/server/handlers/smart-automation';

export const dynamic = 'force-dynamic';
export const DELETE = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleWorkshopTemplateDelete(getDeps(), req, (await ctx.params).id);
