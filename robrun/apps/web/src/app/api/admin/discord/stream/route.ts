import { getDeps } from '@/server/deps';
import { handleCenterStream } from '@/server/handlers/discord-center-live';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const GET = (req: Request) => handleCenterStream(getDeps(), req);
