import { getDeps } from '@/server/deps';
import { handleCenterDraftDelete, handleCenterDraftSave, handleCenterDrafts } from '@/server/handlers/discord-center';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleCenterDrafts(getDeps(), req);
export const POST = (req: Request) => handleCenterDraftSave(getDeps(), req);
export const DELETE = (req: Request) => handleCenterDraftDelete(getDeps(), req);
