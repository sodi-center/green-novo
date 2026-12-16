import { api } from "./client";

/**
 * Привязка бота Max к учётной записи платформы и deep-link в мессенджер.
 * Контракт — docs/02-api-contracts.md, раздел «Бот ↔ Backend (сервисный токен)».
 */

/** Ответ POST /auth/bot/link-code/: одноразовый 6-значный код привязки. */
export interface BotLinkCode {
  code: string;
  ttl_seconds: number;
}

// Фолбэк, если VITE_MAX_BOT_URL не задан в корневом .env (шаблон — .env.example).
const DEFAULT_MAX_BOT_URL = "https://max.ru/id615424109606_2_bot";
// Max ограничивает payload события bot_started 128 символами.
const MAX_START_PAYLOAD_LENGTH = 128;

export async function requestBotLinkCode(signal?: AbortSignal): Promise<BotLinkCode> {
  const { data } = await api.post<BotLinkCode>("/auth/bot/link-code/", undefined, { signal });
  return data;
}

/** Отвязать бота: отозвать все гранты текущего пользователя. */
export async function unlinkBot(): Promise<void> {
  await api.delete("/auth/bot/link/");
}

/**
 * Ссылка на бота в Max с кодом привязки в start=: «link:<code>», а с вопросом
 * из карточки растения — «link:<code>:ask:<plant_id>:<urlencode(question)>».
 * Вопрос при необходимости обрезается по одному символу, чтобы payload
 * уложился в лимит Max (обрезка до кодирования — кавычки и кириллица
 * удлиняются encodeURIComponent'ом в 2–3 раза).
 */
export function buildBotLink(code: string, ask?: { plantId: number; question: string }): string {
  const botUrl = import.meta.env.VITE_MAX_BOT_URL || DEFAULT_MAX_BOT_URL;
  let question = ask ? ask.question.trim() : "";
  let payload = `link:${code}`;
  if (ask) {
    payload += `:ask:${ask.plantId}:`;
    while (
      question.length > 0 &&
      payload.length + encodeURIComponent(question).length > MAX_START_PAYLOAD_LENGTH
    ) {
      question = question.slice(0, -1);
    }
    payload += encodeURIComponent(question);
  }
  return `${botUrl}?start=${encodeURIComponent(payload)}`;
}
