import { getDeps } from '@/server/deps';
import { handleLlmAdminSettings } from '@/server/handlers/llm-admin';

export const dynamic = 'force-dynamic';
export const PUT = (req: Request) => handleLlmAdminSettings(getDeps(), req);
