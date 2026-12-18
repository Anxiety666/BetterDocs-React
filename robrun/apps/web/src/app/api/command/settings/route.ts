import { getDeps } from '@/server/deps';
import { handleCommandSettingsGet, handleCommandSettingsSave } from '@/server/handlers/command';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleCommandSettingsGet(getDeps(), req);
export const PUT = (req: Request) => handleCommandSettingsSave(getDeps(), req);
