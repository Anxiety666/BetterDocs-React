import { getDeps } from '@/server/deps';
import { handleProgressionEquipTitle, handleProgressionTitles } from '@/server/handlers/progression';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleProgressionTitles(getDeps(), req);
export const PUT = (req: Request) => handleProgressionEquipTitle(getDeps(), req);
