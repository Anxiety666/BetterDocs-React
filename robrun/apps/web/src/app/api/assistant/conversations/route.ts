import { getDeps } from '@/server/deps';
import { handleAssistantDeleteAll, handleAssistantList } from '@/server/handlers/assistant';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleAssistantList(getDeps(), req);
export const DELETE = (req: Request) => handleAssistantDeleteAll(getDeps(), req);
