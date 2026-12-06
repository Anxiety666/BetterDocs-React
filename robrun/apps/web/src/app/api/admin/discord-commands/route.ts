import { getDeps } from '@/server/deps';
import { handleGetDiscordCommands } from '@/server/handlers/discord-commands';

export const dynamic = 'force-dynamic';

export function GET(req: Request) {
  return handleGetDiscordCommands(getDeps(), req);
}
