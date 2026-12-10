import { getDeps } from '@/server/deps';
import { handleAdminAcademy, handleAdminSaveModule } from '@/server/handlers/academy';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleAdminAcademy(getDeps(), req);
export const PUT = (req: Request) => handleAdminSaveModule(getDeps(), req);
