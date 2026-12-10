import {
  MessageFlags,
  type AutocompleteInteraction,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type StringSelectMenuInteraction,
} from 'discord.js';
import type { AutocompleteInteractionLike, ButtonInteractionLike, CommandInteractionLike } from './handler';

/** Adaptateurs entre les interactions réelles de discord.js et les interfaces minimales du gestionnaire. */
export function wrapCommand(i: ChatInputCommandInteraction): CommandInteractionLike {
  return {
    id: i.id,
    guildId: i.guildId,
    user: { id: i.user.id, bot: i.user.bot },
    commandName: i.commandName,
    deferReply: async () => void (await i.deferReply({ flags: MessageFlags.Ephemeral })),
    editReply: async (payload) => void (await i.editReply(payload)),
    followUp: async (payload) => void (await i.followUp(payload)),
    option: {
      user: (name) => {
        const u = i.options.getUser(name);
        return u ? { id: u.id, bot: u.bot } : null;
      },
      string: (name) => i.options.getString(name),
      integer: (name) => i.options.getInteger(name),
      boolean: (name) => i.options.getBoolean(name),
      subcommand: () => i.options.getSubcommand(false),
      role: (name) => i.options.getRole(name)?.id ?? null,
      channel: (name) => i.options.getChannel(name)?.id ?? null,
    },
  };
}

export function wrapButton(i: ButtonInteraction | StringSelectMenuInteraction): ButtonInteractionLike {
  return {
    ...(i.isStringSelectMenu() ? { values: i.values } : {}),
    id: i.id,
    guildId: i.guildId,
    user: { id: i.user.id, bot: i.user.bot },
    customId: i.customId,
    deferUpdate: async () => void (await i.deferUpdate()),
    editReply: async (payload) => void (await i.editReply(payload)),
    followUpPrivate: async (payload) => void (await i.followUp({ ...(payload as object), flags: MessageFlags.Ephemeral })),
    followUpPublic: async (payload) => void (await i.followUp(payload)),
  };
}

export function wrapAutocomplete(i: AutocompleteInteraction): AutocompleteInteractionLike {
  const focused = i.options.getFocused(true);
  return {
    id: i.id,
    guildId: i.guildId,
    user: { id: i.user.id, bot: i.user.bot },
    commandName: i.commandName,
    focused: { name: focused.name, value: String(focused.value) },
    respond: async (choices) => void (await i.respond(choices)),
  };
}
