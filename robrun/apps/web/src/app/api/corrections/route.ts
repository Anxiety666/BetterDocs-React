import { getDeps } from '@/server/deps';
import { handleApplyCorrection, handleCorrectionHistory } from '@/server/handlers/corrections';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleCorrectionHistory(getDeps(), req);
export const POST = (req: Request) => handleApplyCorrection(getDeps(), req);
