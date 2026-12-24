import { getDeps } from '@/server/deps';
import { handleWorkshopTemplateSave } from '@/server/handlers/smart-automation';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleWorkshopTemplateSave(getDeps(), req);
