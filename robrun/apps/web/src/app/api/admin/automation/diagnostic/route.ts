import { getDeps } from '@/server/deps';
import { handleAutomationDiagnostic } from '@/server/handlers/automation';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleAutomationDiagnostic(getDeps(), req);
