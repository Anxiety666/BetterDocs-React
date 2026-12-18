import { getDeps } from '@/server/deps';
import { handleMyPreparation } from '@/server/handlers/command';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleMyPreparation(getDeps(), req);
