import { getDeps } from '@/server/deps';
import { handleAssistantMemoryDelete, handleAssistantMemoryGet, handleAssistantMemoryPut } from '@/server/handlers/assistant';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleAssistantMemoryGet(getDeps(), req);
export const PUT = (req: Request) => handleAssistantMemoryPut(getDeps(), req);
export const DELETE = (req: Request) => handleAssistantMemoryDelete(getDeps(), req);
