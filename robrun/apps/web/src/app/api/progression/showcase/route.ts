import { getDeps } from '@/server/deps';
import { handleProgressionShowcase } from '@/server/handlers/progression';

export const dynamic = 'force-dynamic';
export const PUT = (req: Request) => handleProgressionShowcase(getDeps(), req);
