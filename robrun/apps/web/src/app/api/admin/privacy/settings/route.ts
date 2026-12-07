import { getDeps } from '@/server/deps';
import { handlePutSettings, handleResolveSettings } from '@/server/handlers/privacy';

export const dynamic = 'force-dynamic';
export const PUT = (req: Request) => handlePutSettings(getDeps(), req);
export const POST = (req: Request) => handleResolveSettings(getDeps(), req);
