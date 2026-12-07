import { getDeps } from '@/server/deps';
import { handleRetryFinancialNotifications } from '@/server/handlers/financial-notifications';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleRetryFinancialNotifications(getDeps(), req);
