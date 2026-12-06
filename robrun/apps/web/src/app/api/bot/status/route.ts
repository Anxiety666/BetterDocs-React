import { getDeps } from '@/server/deps';
import { handleBotStatus } from '@/server/handlers/bot';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleBotStatus(getDeps(), req);
