import { getDeps } from '@/server/deps';
import { handleAssetsDashboard, handleAssetsSync } from '@/server/handlers/assets';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleAssetsDashboard(getDeps(), req);
export const POST = (req: Request) => handleAssetsSync(getDeps(), req);
