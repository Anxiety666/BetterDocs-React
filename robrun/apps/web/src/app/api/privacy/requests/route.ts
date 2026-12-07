import { getDeps } from '@/server/deps';
import { handleCreateRequest, handleListOwnRequests } from '@/server/handlers/privacy';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleListOwnRequests(getDeps(), req);
export const POST = (req: Request) => handleCreateRequest(getDeps(), req);
