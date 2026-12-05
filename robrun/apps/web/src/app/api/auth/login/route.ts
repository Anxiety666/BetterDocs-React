import { getDeps } from '@/server/deps';
import { handleLogin } from '@/server/handlers/auth';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleLogin(getDeps(), req);
