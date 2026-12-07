import { getDeps } from '@/server/deps';
import { handlePreviewCorrection } from '@/server/handlers/corrections';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handlePreviewCorrection(getDeps(), req);
