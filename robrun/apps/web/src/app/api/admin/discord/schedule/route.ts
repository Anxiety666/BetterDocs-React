import { getDeps } from '@/server/deps';
import { handleScheduleCreate, handleScheduleList } from '@/server/handlers/discord-center-extra';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleScheduleList(getDeps(), req);
export const POST = (req: Request) => handleScheduleCreate(getDeps(), req);
