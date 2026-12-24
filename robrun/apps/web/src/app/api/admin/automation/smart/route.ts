import { getDeps } from '@/server/deps';
import { handleSmartOverview } from '@/server/handlers/smart-automation';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleSmartOverview(getDeps(), req);
