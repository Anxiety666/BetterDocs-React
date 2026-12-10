import { getDeps } from '@/server/deps';
import { handleAssistantFeedbackHandle } from '@/server/handlers/assistant';

export const dynamic = 'force-dynamic';
interface Ctx {
  params: Promise<{ id: string }>;
}
export const POST = async (req: Request, { params }: Ctx) => handleAssistantFeedbackHandle(getDeps(), req, (await params).id);
