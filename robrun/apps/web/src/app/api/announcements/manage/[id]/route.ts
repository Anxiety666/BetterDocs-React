import { getDeps } from '@/server/deps';
import { handleUpdateAnnouncement } from '@/server/handlers/announcements';

export const dynamic = 'force-dynamic';
export const PATCH = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleUpdateAnnouncement(getDeps(), req, (await ctx.params).id);
