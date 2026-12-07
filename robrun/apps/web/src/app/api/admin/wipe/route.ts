import { getDeps } from '@/server/deps';
import { handleGetWipe, handleRequestWipe } from '@/server/handlers/sessions';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleGetWipe(getDeps(), req);
export const POST = (req: Request) => handleRequestWipe(getDeps(), req);
