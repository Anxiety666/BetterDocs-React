import { getDeps } from '@/server/deps';
import { handleCenterDiagnostic } from '@/server/handlers/discord-center';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleCenterDiagnostic(getDeps(), req);
