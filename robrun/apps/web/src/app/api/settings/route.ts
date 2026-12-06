import { getDeps } from '@/server/deps';
import { handleGetSettings, handleUpdateSettings } from '@/server/handlers/settings';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleGetSettings(getDeps(), req);
export const PATCH = (req: Request) => handleUpdateSettings(getDeps(), req);
