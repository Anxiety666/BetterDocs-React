import { getDeps } from '@/server/deps';
import { handleReinstallDiscordCommands } from '@/server/handlers/discord-commands';

export const dynamic = 'force-dynamic';

export function POST(req: Request) {
  return handleReinstallDiscordCommands(getDeps(), req);
}
