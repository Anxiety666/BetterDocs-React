import { getDeps } from '@/server/deps';
import { handleGetFinancialNotifications, handlePutFinancialNotifications } from '@/server/handlers/financial-notifications';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleGetFinancialNotifications(getDeps(), req);
export const PUT = (req: Request) => handlePutFinancialNotifications(getDeps(), req);
