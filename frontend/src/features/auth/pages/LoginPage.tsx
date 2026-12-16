import {
  IonButton,
  IonContent,
  IonInput,
  IonInputPasswordToggle,
  IonNote,
  IonPage,
  IonSpinner,
  useIonRouter,
} from "@ionic/react";
import { isAxiosError } from "axios";
import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";

import { BrandMark } from "../../../shared/components/BrandMark";
import { useAuthStore } from "../../../shared/stores/auth";

const simpleJwtMessages: Record<string, string> = {
  "No active account found with the given credentials": "Неверный логин или пароль",
  "Unable to log in with provided credentials.": "Неверный логин или пароль",
  "No active account found for the given token.": "Сессия недействительна. Войдите ещё раз.",
  "Token is invalid or expired": "Сессия истекла. Войдите ещё раз.",
  "Token is invalid": "Сессия недействительна. Войдите ещё раз.",
  "Given token not valid for any token type": "Сессия недействительна. Войдите ещё раз.",
  "Token has wrong type": "Сессия недействительна. Войдите ещё раз.",
  "Token has no valid type": "Сессия недействительна. Войдите ещё раз.",
};

function detailText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) return value.map(detailText).filter(Boolean).join(" ");
  return "";
}

function loginErrorText(error: unknown): string {
  if (!isAxiosError(error)) return "Не удалось войти. Попробуйте ещё раз.";
  const data = error.response?.data;
  const payload = data && typeof data === "object"
    ? data as { detail?: unknown; code?: unknown }
    : undefined;
  const detail = detailText(payload?.detail);
  if (payload?.code === "no_active_account" || detail in simpleJwtMessages) {
    return simpleJwtMessages[detail] ?? "Неверный логин или пароль";
  }
  if (detail) {
    // simplejwt не переведён на LANGUAGE_CODE=ru: английский detail не показываем сырым.
    if (/^[\x00-\x7F]+$/.test(detail) && /[A-Za-z]/.test(detail)) {
      return payload?.code === "token_not_valid"
        ? "Сессия недействительна. Войдите ещё раз."
        : "Неверный логин или пароль";
    }
    return detail;
  }
  return error.response ? "Не удалось войти. Попробуйте ещё раз." : "Нет связи с сервером. Проверьте подключение.";
}

/** Экран входа. Регистрация учителя — /register/teacher, ученики входят по коду. */
export function LoginPage() {
  const login = useAuthStore((state) => state.login);
  const status = useAuthStore((state) => state.status);
  const router = useIonRouter();

  const [searchParams] = useSearchParams();
  const next = searchParams.get("next");
  const target = next && next.startsWith("/") ? next : "/plants";

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Переход после входа — через роутер Ionic: <Navigate /> монтирует кабинет
  // поверх стека Ionic, и вкладки не переключаются до перезагрузки.
  useEffect(() => {
    if (status === "authed") {
      router.push(target, "forward", "replace");
    }
  }, [status, target, router]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(username, password);
    } catch (err) {
      setError(loginErrorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <IonPage>
      <IonContent className="login-content">
        {/* DIV на всю ширину экрана: при вертикальном скролле полоса прокрутки
            прижимается к краю экрана, а не к узкой колонке. Контент внутри
            остаётся центрированной колонкой (docs/06-brandbook.md). */}
        <div className="flex min-h-full w-full min-w-0 flex-col justify-center px-4 py-4">
          <div className="mx-auto w-full max-w-md">
            {/* Полноразмерный логотип над названием (docs/06-brandbook.md п. 1) */}
            <BrandMark text="Платформа ухода за растениями" full />

            <form onSubmit={handleSubmit} className="space-y-3">
              <IonInput
                label="Логин"
                labelPlacement="stacked"
                fill="outline"
                autocomplete="username"
                value={username}
                onIonInput={(event) => setUsername(event.detail.value ?? "")}
              />
              <IonInput
                label="Пароль"
                labelPlacement="stacked"
                fill="outline"
                type="password"
                autocomplete="current-password"
                value={password}
                onIonInput={(event) => setPassword(event.detail.value ?? "")}
              >
                <IonInputPasswordToggle slot="end" color="medium" />
              </IonInput>
              {error && <IonNote color="danger">{error}</IonNote>}
              <IonButton type="submit" expand="block" disabled={busy || !username || !password}>
                {busy ? <IonSpinner name="dots" /> : "Войти"}
              </IonButton>
            </form>

            <IonButton expand="block" fill="outline" routerLink="/map">
              Зелёная карта · без входа
            </IonButton>

            <IonButton expand="block" fill="clear" color="medium" routerLink="/register/teacher">
              Заявка учителя
            </IonButton>

            {import.meta.env.DEV && (
              <p className="mt-6 mb-0 text-center text-xs text-(--ion-color-medium)">
                Демо: S0001 / demo1234 · T0001 / demo1234
              </p>
            )}
          </div>
        </div>
      </IonContent>
    </IonPage>
  );
}
