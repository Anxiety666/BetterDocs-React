import { getDeps } from '@/server/deps';
import { handleCreateCategory, handleListCategories } from '@/server/handlers/treasury';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleListCategories(getDeps(), req);
export const POST = (req: Request) => handleCreateCategory(getDeps(), req);
