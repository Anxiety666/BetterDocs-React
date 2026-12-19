import { getDeps } from '@/server/deps';
import { handleIdentityCard } from '@/server/handlers/identity-card';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const GET = (req: Request) => handleIdentityCard(getDeps(), req);
