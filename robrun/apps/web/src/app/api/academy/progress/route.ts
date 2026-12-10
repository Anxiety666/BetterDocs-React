import { getDeps } from '@/server/deps';
import { handleAcademyReset } from '@/server/handlers/academy';

export const dynamic = 'force-dynamic';
export const DELETE = (req: Request) => handleAcademyReset(getDeps(), req);
