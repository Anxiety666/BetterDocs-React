import { getDeps } from '@/server/deps';
import { handleCenterInbox } from '@/server/handlers/discord-center-live';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleCenterInbox(getDeps(), req);
