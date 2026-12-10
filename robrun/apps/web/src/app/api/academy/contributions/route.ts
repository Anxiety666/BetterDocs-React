import { getDeps } from '@/server/deps';
import { handleAcademyContribute } from '@/server/handlers/academy';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleAcademyContribute(getDeps(), req);
