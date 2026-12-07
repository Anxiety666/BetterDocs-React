import { getDeps } from '@/server/deps';
import { handleAdminListRequests } from '@/server/handlers/privacy';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleAdminListRequests(getDeps(), req);
