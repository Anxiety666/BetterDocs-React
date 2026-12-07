import { getDeps } from '@/server/deps';
import { handleGetEventSettings, handlePutEventSettings } from '@/server/handlers/events';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleGetEventSettings(getDeps(), req);
export const PUT = (req: Request) => handlePutEventSettings(getDeps(), req);
