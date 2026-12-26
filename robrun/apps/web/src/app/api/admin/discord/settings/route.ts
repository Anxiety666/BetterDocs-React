import { getDeps } from '@/server/deps';
import { handleCenterSettingsGet, handleCenterSettingsPut } from '@/server/handlers/discord-center';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleCenterSettingsGet(getDeps(), req);
export const PUT = (req: Request) => handleCenterSettingsPut(getDeps(), req);
