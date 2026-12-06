import { getDeps } from '@/server/deps';
import { handleListTemplates } from '@/server/handlers/templates';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleListTemplates(getDeps(), req);
