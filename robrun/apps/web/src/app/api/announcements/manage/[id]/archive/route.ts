import { getDeps } from '@/server/deps';
import { handleArchiveAnnouncement } from '@/server/handlers/announcements';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handleArchiveAnnouncement(getDeps(), req, (await ctx.params).id);
