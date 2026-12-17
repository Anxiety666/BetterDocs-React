import { getDeps } from '@/server/deps';
import { handleAssetsBatch } from '@/server/handlers/assets';

export const dynamic = 'force-dynamic';
export const POST = async (req: Request) => handleAssetsBatch(getDeps(), req);
