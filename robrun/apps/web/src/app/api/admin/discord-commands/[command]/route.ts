import { getDeps } from '@/server/deps';
import { handleUpdateDiscordCommand } from '@/server/handlers/discord-commands';

export const dynamic = 'force-dynamic';

export async function PATCH(req: Request, ctx: { params: Promise<{ command: string }> }) {
  const { command } = await ctx.params;
  return handleUpdateDiscordCommand(getDeps(), req, command);
}
