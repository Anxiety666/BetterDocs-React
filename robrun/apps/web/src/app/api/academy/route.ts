import { getDeps } from '@/server/deps';
import { handleAcademyOverview } from '@/server/handlers/academy';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleAcademyOverview(getDeps(), req);
