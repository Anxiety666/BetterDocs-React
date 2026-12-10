import { getDeps } from '@/server/deps';
import { handleGetDepartures, handlePlanDeparture } from '@/server/handlers/departures';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleGetDepartures(getDeps(), req);
export const POST = (req: Request) => handlePlanDeparture(getDeps(), req);
