import { getDeps } from '@/server/deps';
import { handleTestFinancialNotification } from '@/server/handlers/financial-notifications';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleTestFinancialNotification(getDeps(), req);
