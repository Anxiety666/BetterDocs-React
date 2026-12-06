import { getDeps } from '@/server/deps';
import { handleReconcile } from '@/server/handlers/treasury';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleReconcile(getDeps(), req);
