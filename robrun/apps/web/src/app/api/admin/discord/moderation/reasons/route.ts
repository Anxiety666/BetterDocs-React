import { getDeps } from '@/server/deps';
import { handleModReasonAdd, handleModReasons } from '@/server/handlers/discord-center-extra';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleModReasons(getDeps(), req);
export const POST = (req: Request) => handleModReasonAdd(getDeps(), req);
