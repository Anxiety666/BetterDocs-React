import { getDeps } from '@/server/deps';
import { handleModSanction } from '@/server/handlers/discord-center-extra';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleModSanction(getDeps(), req);
