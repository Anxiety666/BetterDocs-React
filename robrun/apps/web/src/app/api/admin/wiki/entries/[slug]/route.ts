import { getDeps } from '@/server/deps';
import { handleWikiAdminGet, handleWikiAdminPut } from '@/server/handlers/wiki-admin';

export const dynamic = 'force-dynamic';
interface Ctx {
  params: Promise<{ slug: string }>;
}
export const GET = async (req: Request, { params }: Ctx) => handleWikiAdminGet(getDeps(), req, (await params).slug);
export const PUT = async (req: Request, { params }: Ctx) => handleWikiAdminPut(getDeps(), req, (await params).slug);
