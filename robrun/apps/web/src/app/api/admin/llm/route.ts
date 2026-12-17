import { getDeps } from '@/server/deps';
import { handleLlmAdminOverview } from '@/server/handlers/llm-admin';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleLlmAdminOverview(getDeps(), req);
