import { getDeps } from '@/server/deps';
import { handleLlmAdminStop } from '@/server/handlers/llm-admin';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleLlmAdminStop(getDeps(), req);
