import { getDeps } from '@/server/deps';
import { handleAutopilot } from '@/server/handlers/autopilot';

export const dynamic = 'force-dynamic';

interface Ctx {
  params: Promise<{ path: string[] }>;
}
export const GET = async (req: Request, c: Ctx) => handleAutopilot(getDeps(), req, (await c.params).path);
export const POST = async (req: Request, c: Ctx) => handleAutopilot(getDeps(), req, (await c.params).path);
