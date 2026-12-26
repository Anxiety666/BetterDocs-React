import { getDeps } from '@/server/deps';
import { handleModReportCreate, handleModReports } from '@/server/handlers/discord-center-extra';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleModReports(getDeps(), req);
export const POST = (req: Request) => handleModReportCreate(getDeps(), req);
