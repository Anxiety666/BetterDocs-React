import { getDeps } from '@/server/deps';
import { handleManager } from '@/server/handlers/manager';

export const dynamic = 'force-dynamic';

interface Ctx {
  params: Promise<{ path: string[] }>;
}
export const GET = async (req: Request, c: Ctx) => handleManager(getDeps(), req, (await c.params).path);
export const POST = async (req: Request, c: Ctx) => handleManager(getDeps(), req, (await c.params).path);
