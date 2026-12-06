import { getDeps } from '@/server/deps';
import { handleDashboard } from '@/server/handlers/dashboard';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleDashboard(getDeps(), req);
