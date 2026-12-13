import axios, {
  AxiosError,
  AxiosHeaders,
  type AxiosRequestConfig,
  type RawAxiosHeaders,
} from "axios";

// Токены хранятся в localStorage. Владелец блока auth: shared/ — командам
// менять авторизационную логику не нужно, она уже подключена в api-клиенте.

const ACCESS_KEY = "gn_access";
const REFRESH_KEY = "gn_refresh";

export const tokens = {
  get access(): string | null {
    return localStorage.getItem(ACCESS_KEY);
  },
  get refresh(): string | null {
    return localStorage.getItem(REFRESH_KEY);
  },
  set(access: string, refresh?: string | null): void {
    localStorage.setItem(ACCESS_KEY, access);
    if (refresh) localStorage.setItem(REFRESH_KEY, refresh);
  },
  clear(): void {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
  },
};

export const api = axios.create({ baseURL: "/api/v1" });

api.interceptors.request.use((config) => {
  const access = tokens.access;
  if (access) config.headers.Authorization = `Bearer ${access}`;
  return config;
});

let refreshing: Promise<string | null> | null = null;

export async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = tokens.refresh;
  if (!refreshToken) return null;

  if (!refreshing) {
    refreshing = (async () => {
      try {
        const { data } = await axios.post<{ access: string }>("/api/v1/auth/token/refresh/", {
          refresh: refreshToken,
        });
        tokens.set(data.access);
        return data.access;
      } catch {
        tokens.clear();
        return null;
      } finally {
        refreshing = null;
      }
    })();
  }
  return refreshing;
}

export function isPublicPath(pathname: string = typeof window !== "undefined" ? window.location.pathname : ""): boolean {
  const path = pathname.split("?")[0].split("#")[0];
  const clean = path.replace(/\/+$/, "") || "/";
  return (
    clean === "/map" ||
    clean === "/login" ||
    clean.startsWith("/public/") ||
    clean.startsWith("/register/")
  );
}

type AuthFailureHandler = () => void;
let authFailureHandler: AuthFailureHandler | null = null;

export function setOnAuthFailure(handler: AuthFailureHandler | null): void {
  authFailureHandler = handler;
}

export function redirectToLogin(): void {
  tokens.clear();
  if (authFailureHandler) {
    try {
      authFailureHandler();
    } catch {
      // ignore
    }
  }
  if (typeof window === "undefined" || isPublicPath()) {
    return;
  }
  if (window.location.pathname !== "/login") {
    window.location.href = "/login";
  }
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as (AxiosRequestConfig & { _retry?: boolean }) | undefined;
    const isAuthEndpoint = original?.url?.includes("/auth/token");

    if (error.response?.status === 401 && original && !original._retry && !isAuthEndpoint) {
      original._retry = true;

      // Если другой параллельный запрос уже успел обновить токен в localStorage,
      // используем уже обновлённый access без повторного запроса refresh.
      const currentHeader = original.headers?.Authorization || original.headers?.authorization;
      const currentToken =
        typeof currentHeader === "string"
          ? currentHeader.replace(/^Bearer\s+/i, "")
          : null;

      let access = tokens.access;
      if (!access || access === currentToken) {
        access = await refreshAccessToken();
      }

      if (access) {
        const headers = AxiosHeaders.from((original.headers ?? {}) as RawAxiosHeaders);
        headers.set("Authorization", `Bearer ${access}`);
        original.headers = headers;
        return api.request(original);
      }
      redirectToLogin();
    }
    return Promise.reject(error);
  },
);
