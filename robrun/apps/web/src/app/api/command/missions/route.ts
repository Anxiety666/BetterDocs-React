import { getDeps } from '@/server/deps';
import { handleMissionCreate, handleMissionList } from '@/server/handlers/command';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleMissionList(getDeps(), req);
export const POST = (req: Request) => handleMissionCreate(getDeps(), req);
