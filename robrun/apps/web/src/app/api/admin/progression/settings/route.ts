import { getDeps } from '@/server/deps';
import { handleAdminProgressionSettings } from '@/server/handlers/progression';

export const dynamic = 'force-dynamic';
export const PUT = (req: Request) => handleAdminProgressionSettings(getDeps(), req);
