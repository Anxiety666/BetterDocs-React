import { getDeps } from '@/server/deps';
import { handleUpdateProfile } from '@/server/handlers/profile';

export const dynamic = 'force-dynamic';
export const PATCH = (req: Request) => handleUpdateProfile(getDeps(), req);
