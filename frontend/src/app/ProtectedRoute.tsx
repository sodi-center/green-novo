import { IonSpinner, useIonRouter } from "@ionic/react";
import type { ReactNode } from "react";
import { useLayoutEffect } from "react";
import { Navigate } from "react-router-dom";

import { useAuthStore } from "../shared/stores/auth";

/** Пропускает внутрь только авторизованных; пока профиль грузится — индикатор. */
export function ProtectedRoute({ children }: { children: ReactNode }) {
  const status = useAuthStore((state) => state.status);
  const router = useIonRouter();

  // useLayoutEffect, а не useEffect: редирект гостя должен успеть смонтировать
  // страницу логина до отрисовки браузером коммита, в котором защищённая
  // страница уже вернула null, — иначе экран на кадр-два остаётся пустым
  // (например, при истечении сессии: 401 → status=guest).
  useLayoutEffect(() => {
    if (status === "guest") router.navigateRoot("/login");
  }, [status, router]);

  if (status === "loading") {
    return (
      <div className="flex h-dvh items-center justify-center">
        <IonSpinner name="crescent" />
      </div>
    );
  }
  // Редирект гостя выполняет navigateRoot (Ionic), а не <Navigate replace />:
  // React Router-редирект из вкладочного outlet'а циклит /login ↔ /plants
  // («Too many attempts to navigate or modify history», чёрный экран).
  if (status === "guest") return null;
  return <>{children}</>;
}

/** Пропускает только персонал (учителя и администраторов); учеников возвращает в кабинет. */
export function StaffRoute({ children }: { children: ReactNode }) {
  const user = useAuthStore((state) => state.user);

  if (user?.role !== "teacher" && user?.role !== "admin") return <Navigate to="/plants" replace />;
  return <>{children}</>;
}
