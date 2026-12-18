import { getDeps } from '@/server/deps';
import { handleCommandConflicts } from '@/server/handlers/command';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleCommandConflicts(getDeps(), req);
