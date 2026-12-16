/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Стартовая позиция карт "[широта, долгота]" из корневого .env монорепо (шаблон — .env.example). */
  readonly MAP_START_POSITION?: string;
  /** Ссылка на бота ассистента в Max (deep-link привязки), см. docs/02-api-contracts.md. */
  readonly VITE_MAX_BOT_URL?: string;
}
