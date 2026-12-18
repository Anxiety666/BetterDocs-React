import { getDeps } from '@/server/deps';
import { handleSquadList, handleSquadSave } from '@/server/handlers/command';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleSquadList(getDeps(), req);
export const POST = (req: Request) => handleSquadSave(getDeps(), req, null);
