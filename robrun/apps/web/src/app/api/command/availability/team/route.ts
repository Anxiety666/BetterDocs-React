import { getDeps } from '@/server/deps';
import { handleAvailabilityTeam } from '@/server/handlers/command';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleAvailabilityTeam(getDeps(), req);
