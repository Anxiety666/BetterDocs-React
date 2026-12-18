import { getDeps } from '@/server/deps';
import { handleCommandMembers } from '@/server/handlers/command';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleCommandMembers(getDeps(), req);
