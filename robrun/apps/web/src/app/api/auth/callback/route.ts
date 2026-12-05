import { getDeps } from '@/server/deps';
import { handleCallback } from '@/server/handlers/auth';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleCallback(getDeps(), req);
