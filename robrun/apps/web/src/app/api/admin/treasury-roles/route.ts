import { getDeps } from '@/server/deps';
import { handleApplyTreasuryRoles, handleGetTreasuryRoles } from '@/server/handlers/treasury';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleGetTreasuryRoles(getDeps(), req);
export const POST = (req: Request) => handleApplyTreasuryRoles(getDeps(), req);
