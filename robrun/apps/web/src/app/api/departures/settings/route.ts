import { getDeps } from '@/server/deps';
import { handlePutDepartureSettings } from '@/server/handlers/departures';

export const dynamic = 'force-dynamic';
export const PUT = (req: Request) => handlePutDepartureSettings(getDeps(), req);
