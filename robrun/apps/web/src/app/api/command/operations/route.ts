import { getDeps } from '@/server/deps';
import { handleOperationCreate } from '@/server/handlers/command';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleOperationCreate(getDeps(), req);
