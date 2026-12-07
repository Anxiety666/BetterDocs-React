import { getDeps } from '@/server/deps';
import { handleOwnExport } from '@/server/handlers/privacy';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleOwnExport(getDeps(), req);
