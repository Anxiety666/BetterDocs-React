import { getDeps } from '@/server/deps';
import { handleFinancialNotificationQueue } from '@/server/handlers/financial-notifications';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleFinancialNotificationQueue(getDeps(), req);
