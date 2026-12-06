import { getDeps } from '@/server/deps';
import { handleGetInitialization, handleInitialize } from '@/server/handlers/treasury';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleGetInitialization(getDeps(), req);
export const POST = (req: Request) => handleInitialize(getDeps(), req);
