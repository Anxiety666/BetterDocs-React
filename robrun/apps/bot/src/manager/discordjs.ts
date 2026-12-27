import {
  ActionRowBuilder,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
} from 'discord.js';
import { DEFAULT_BRAND, rebrandPayload, type Brand } from '@robrun/core';
import type { ManagerInteractionLike, ManagerPayload, ModalSpec } from './interactions';

type Source = ButtonInteraction | StringSelectMenuInteraction | ModalSubmitInteraction;

/** Adaptateur discord.js → interface minimale du SERVER MANAGER (réponses toujours privées). */
export function wrapManager(i: Source, getBrand: () => Brand = () => DEFAULT_BRAND): ManagerInteractionLike {
  const brand = (p: ManagerPayload) => rebrandPayload(p as { content?: string; embeds?: unknown[] }, getBrand()) as never;
  return {
    id: i.id,
    guildId: i.guildId,
    user: { id: i.user.id, bot: i.user.bot, username: i.user.username },
    customId: i.customId,
    kind: i.isModalSubmit() ? 'modal' : 'component',
    ...(i.isStringSelectMenu() ? { values: i.values } : {}),
    field: (id) => {
      if (!i.isModalSubmit()) return '';
      try {
        return i.fields.getTextInputValue(id);
      } catch {
        return '';
      }
    },
    reply: async (payload) => void (await i.reply({ ...(brand(payload) as object), flags: MessageFlags.Ephemeral })),
    deferReply: async () => void (await i.deferReply({ flags: MessageFlags.Ephemeral })),
    editReply: async (payload) => void (await i.editReply(brand(payload))),
    showModal: async (spec: ModalSpec) => {
      if (i.isModalSubmit()) return;
      const modal = new ModalBuilder().setCustomId(spec.customId).setTitle(spec.title);
      for (const f of spec.fields) {
        const input = new TextInputBuilder()
          .setCustomId(f.id)
          .setLabel(f.label.slice(0, 45))
          .setStyle(f.style === 'paragraph' ? TextInputStyle.Paragraph : TextInputStyle.Short)
          .setRequired(f.required)
          .setMaxLength(f.maxLength);
        if (f.placeholder) input.setPlaceholder(f.placeholder.slice(0, 100));
        modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(input));
      }
      await i.showModal(modal);
    },
  };
}
