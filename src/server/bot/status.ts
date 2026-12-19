import "server-only";
import type { InlineKeyboard } from "grammy";
import type { BotContext } from "./context";

export interface StatusExtra {
  reply_markup?: InlineKeyboard;
  parse_mode?: "HTML";
}

/**
 * Одно «живое» сообщение на шаг с AI: «🔎 Разбираю…» → результат.
 * Пользователь видит, как ответ появляется на месте статуса, а не россыпь сообщений.
 */
export class Status {
  private constructor(
    private readonly ctx: BotContext,
    private chatId: number,
    private messageId: number | null,
  ) {}

  /** Новое статус-сообщение. */
  static async start(ctx: BotContext, text: string): Promise<Status> {
    const msg = await ctx.reply(text);
    return new Status(ctx, msg.chat.id, msg.message_id);
  }

  /** Статус поверх сообщения с кнопкой, которую только что нажали. */
  static fromCallback(ctx: BotContext): Status | null {
    const msg = ctx.callbackQuery?.message;
    return msg ? new Status(ctx, msg.chat.id, msg.message_id) : null;
  }

  /** Меняет текст; если править нельзя (удалено, слишком старое) — шлёт новым сообщением. */
  async update(text: string, extra: StatusExtra = {}): Promise<void> {
    if (this.messageId !== null) {
      try {
        await this.ctx.api.editMessageText(this.chatId, this.messageId, text, {
          ...extra,
          link_preview_options: { is_disabled: true },
        });
        return;
      } catch (error) {
        // «message is not modified» — текст тот же, это не ошибка.
        if (String(error).includes("message is not modified")) return;
      }
    }
    const msg = await this.ctx.reply(text, { ...extra, link_preview_options: { is_disabled: true } });
    this.chatId = msg.chat.id;
    this.messageId = msg.message_id;
  }

  /** id сообщения, на котором сейчас стоит статус: по нему узнаём ответ (reply) на карточку. */
  get id(): number | null {
    return this.messageId;
  }

  async remove(): Promise<void> {
    if (this.messageId === null) return;
    await this.ctx.api.deleteMessage(this.chatId, this.messageId).catch(() => undefined);
    this.messageId = null;
  }
}

/** «Печатает…» без ожидания: индикатор появляется сразу, ответ не задерживается. */
export function showTyping(ctx: BotContext): void {
  if (!ctx.chat) return;
  void ctx.api.sendChatAction(ctx.chat.id, "typing").catch(() => undefined);
}
