import { getDeps } from '@/server/deps';
import { handleAssistantDelete, handleAssistantGet, handleAssistantRename } from '@/server/handlers/assistant';

export const dynamic = 'force-dynamic';
interface Ctx {
  params: Promise<{ id: string }>;
}
export const GET = async (req: Request, { params }: Ctx) => handleAssistantGet(getDeps(), req, (await params).id);
export const DELETE = async (req: Request, { params }: Ctx) => handleAssistantDelete(getDeps(), req, (await params).id);
export const PATCH = async (req: Request, { params }: Ctx) => handleAssistantRename(getDeps(), req, (await params).id);
