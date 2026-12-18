import { getDeps } from '@/server/deps';
import { handleCommandAssets } from '@/server/handlers/command';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleCommandAssets(getDeps(), req);
