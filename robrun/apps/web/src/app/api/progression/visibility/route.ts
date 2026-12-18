import { getDeps } from '@/server/deps';
import { handleProgressionVisibility } from '@/server/handlers/progression';

export const dynamic = 'force-dynamic';
export const PUT = (req: Request) => handleProgressionVisibility(getDeps(), req);
