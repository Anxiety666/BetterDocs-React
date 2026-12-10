import { getDeps } from '@/server/deps';
import { handleAcademyFavorite } from '@/server/handlers/academy';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleAcademyFavorite(getDeps(), req);
