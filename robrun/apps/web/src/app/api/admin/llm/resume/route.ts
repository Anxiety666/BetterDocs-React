import { getDeps } from '@/server/deps';
import { handleLlmAdminResume } from '@/server/handlers/llm-admin';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleLlmAdminResume(getDeps(), req);
