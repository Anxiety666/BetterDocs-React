import { getDeps } from '@/server/deps';
import { handleAvailabilityAdd, handleAvailabilityGet, handleAvailabilityRemove, handleAvailabilitySave } from '@/server/handlers/command';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleAvailabilityGet(getDeps(), req);
export const POST = (req: Request) => handleAvailabilityAdd(getDeps(), req);
export const DELETE = (req: Request) => handleAvailabilityRemove(getDeps(), req);
export const PUT = (req: Request) => handleAvailabilitySave(getDeps(), req);
