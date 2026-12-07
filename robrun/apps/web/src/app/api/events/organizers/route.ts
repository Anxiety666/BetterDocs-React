import { getDeps } from '@/server/deps';
import { handleEventOrganizers } from '@/server/handlers/events';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleEventOrganizers(getDeps(), req);
