import {
  IonApp,
  IonBadge,
  IonIcon,
  IonLabel,
  IonRouterOutlet,
  IonTabBar,
  IonTabButton,
  IonTabs,
  setupIonicReact,
} from "@ionic/react";
import { IonReactRouter } from "@ionic/react-router";
import { bookOutline, leafOutline, peopleOutline, personOutline, schoolOutline, waterOutline } from "ionicons/icons";
import { useEffect, useState } from "react";
import { Navigate, Route, useLocation } from "react-router-dom";

import { LoginPage } from "../features/auth/pages/LoginPage";
import { SchoolDetailPage } from "../features/auth/pages/SchoolDetailPage";
import { SchoolsPage } from "../features/auth/pages/SchoolsPage";
import { StudentRegisterPage } from "../features/auth/pages/StudentRegisterPage";
import { TeacherDetailPage } from "../features/auth/pages/TeacherDetailPage";
import { TeacherRegisterPage } from "../features/auth/pages/TeacherRegisterPage";
import { TeachersPage } from "../features/auth/pages/TeachersPage";
import { DiaryPage } from "../features/diary/pages/DiaryPage";
import { DiaryFormPage } from "../features/diary/pages/DiaryFormPage";
import { TeacherJournalPage } from "../features/diary/pages/TeacherJournalPage";
import { PlantDetailPage } from "../features/plants/pages/PlantDetailPage";
import { PlantFormPage } from "../features/plants/pages/PlantFormPage";
import { PlantsPage } from "../features/plants/pages/PlantsPage";
import { PublicMapPage } from "../features/plants/pages/PublicMapPage";
import { PublicPlantPage } from "../features/plants/pages/PublicPlantPage";
import { PlantRequestFormPage } from "../features/plants/pages/PlantRequestFormPage";
import { PlantRequestsPage } from "../features/plants/pages/PlantRequestsPage";
import { ProfilePage } from "../features/profile/pages/ProfilePage";
import { LiveWateringPage } from "../features/watering/pages/LiveWateringPage";
import { useSchedules } from "../features/watering/useSchedules";
import { useAuthStore } from "../shared/stores/auth";
import { ProtectedRoute, StaffRoute } from "./ProtectedRoute";

// Material (md) — стиль компонентов по умолчанию (docs/06-brandbook.md п. 7):
// без конфига Ionic сам выбирает режим по платформе (на iPhone — iOS-стиль).
setupIonicReact({ mode: "md" });

export function App() {
  const bootstrap = useAuthStore((state) => state.bootstrap);
  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  return (
    <IonApp>
      <IonReactRouter>
        {/* animated={false}: все внутренние переходы (вкладки, карта) для корневого
            outlet — это same-view переходы wildcard-маршрута, и на анимированном
            режиме Ionic клонирует весь контейнер вкладок: мёртвая копия страницы
            ложится поверх и закрывает собой всю анимацию до конца кадра, а затем
            убирается рывком («моргание» при логине/логауте/открытии карты).
            Мгновенная подмена без анимации лишена этих промежуточных кадров;
            живые переходы остаются у табового outlet внутри AppTabs. */}
        <IonRouterOutlet animated={false}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register/teacher" element={<TeacherRegisterPage />} />
          <Route path="/register/student/:inviteUuid" element={<StudentRegisterPage />} />
          <Route path="*" element={<AppTabs />} />
        </IonRouterOutlet>
      </IonReactRouter>
    </IonApp>
  );
}

/**
 * Все маршруты, кроме логина/регистрации, живут внутри вкладок: IonTabs смонтирован
 * один раз и больше не размонтируется. Раньше /map и /public/* были соседями
 * wildcard-маршрута с IonTabs в корневом IonRouterOutlet — при возврате из карты
 * Ionic оставлял в DOM «мёртвую» копию вкладок, и клики по таббару переставали
 * переключать страницы (помогала только перезагрузка).
 *
 * Сюда же переехала проблема catchall из предыдущей структуры: wildcard "*" ниже
 * перехватывает только неизвестные пути — /map и /public/* объявлены раньше него,
 * поэтому публичные страницы не отбрасываются на /plants и их запросы не отменяются
 * на полпути (NS_BINDING_ABORTED у GET /api/v1/plants/map/ в Firefox).
 */
function AppTabs() {
  const location = useLocation();
  const user = useAuthStore((state) => state.user);
  const schedules = useSchedules();
  const wateringToday = schedules.data?.filter((item) => item.status === "watering_today").length ?? 0;
  const isStaff = user?.role === "teacher" || user?.role === "admin";
  // Публичные зоны без кабинета: таббар не показываем.
  const hideTabBar = location.pathname === "/map" || location.pathname.startsWith("/public");
  // Команда 2: перезагрузка живой страницы полива по каждому клику на вкладку.
  const [wateringTabPress, setWateringTabPress] = useState(0);

  return (
    <IonTabs>
      <IonRouterOutlet>
        {/* Публичные страницы карты — без входа (попадают в тот же outlet, чтобы
            не размонтировать IonTabs при переходе в кабинет и обратно) */}
        <Route path="/map" element={<PublicMapPage />} />
        <Route path="/public/plants/:id" element={<PublicPlantPage />} />

        <Route path="/plants" element={<ProtectedRoute><PlantsPage /></ProtectedRoute>} />
        <Route path="/plants/new" element={<ProtectedRoute><PlantFormPage /></ProtectedRoute>} />
        <Route path="/plants/requests" element={<ProtectedRoute><PlantRequestsPage /></ProtectedRoute>} />
        <Route path="/plants/requests/new" element={<ProtectedRoute><PlantRequestFormPage /></ProtectedRoute>} />
        <Route path="/plants/:id/edit" element={<ProtectedRoute><PlantFormPage /></ProtectedRoute>} />
        <Route path="/plants/:id" element={<ProtectedRoute><PlantDetailPage /></ProtectedRoute>} />

        {/* Маршрут полива (от команды 2) */}
        <Route path="/watering" element={<ProtectedRoute><LiveWateringPage tabPress={wateringTabPress} /></ProtectedRoute>} />

        {/* АВТОМАТИЧЕСКИЙ РОУТИНГ ДЛЯ ДНЕВНИКА (от команды 4) */}
        <Route path="/diary" element={<ProtectedRoute>{isStaff ? <TeacherJournalPage /> : <DiaryPage />}</ProtectedRoute>} />
        <Route path="/diary/new" element={<ProtectedRoute>{isStaff ? <TeacherJournalPage /> : <DiaryFormPage />}</ProtectedRoute>} />
        <Route path="/diary/:id/edit" element={<ProtectedRoute><DiaryFormPage /></ProtectedRoute>} />
        <Route path="/diary/teacher" element={<ProtectedRoute>{isStaff ? <TeacherJournalPage /> : <DiaryPage />}</ProtectedRoute>} />

        <Route path="/teachers" element={<StaffRoute><TeachersPage /></StaffRoute>} />
        <Route path="/teachers/:id" element={<StaffRoute><TeacherDetailPage /></StaffRoute>} />
        <Route path="/schools" element={<StaffRoute><SchoolsPage /></StaffRoute>} />
        <Route path="/schools/:id" element={<StaffRoute><SchoolDetailPage /></StaffRoute>} />
        <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
        <Route path="/" element={<Navigate to="/plants" replace />} />
        <Route path="*" element={<Navigate to="/plants" replace />} />
      </IonRouterOutlet>

      <IonTabBar slot="bottom" className={hideTabBar ? "ion-hide" : undefined}>
        <IonTabButton tab="plants" href="/plants">
          <IonIcon aria-hidden="true" icon={leafOutline} />
          <IonLabel>Растения</IonLabel>
        </IonTabButton>
        <IonTabButton tab="watering" href="/watering" onClick={() => setWateringTabPress((count) => count + 1)}>
          <IonIcon aria-hidden="true" icon={waterOutline} />
          <IonLabel>Полив</IonLabel>
          {wateringToday > 0 && <IonBadge color="danger">{wateringToday}</IonBadge>}
        </IonTabButton>
        <IonTabButton tab="diary" href="/diary">
          <IonIcon aria-hidden="true" icon={bookOutline} />
          <IonLabel>Дневник</IonLabel>
        </IonTabButton>
        {isStaff && (
          <IonTabButton tab="teachers" href="/teachers">
            <IonIcon aria-hidden="true" icon={peopleOutline} />
            <IonLabel>Учителя</IonLabel>
          </IonTabButton>
        )}
        {isStaff && (
          <IonTabButton tab="schools" href="/schools">
            <IonIcon aria-hidden="true" icon={schoolOutline} />
            <IonLabel>Школы</IonLabel>
          </IonTabButton>
        )}
        <IonTabButton tab="profile" href="/profile">
          <IonIcon aria-hidden="true" icon={personOutline} />
          <IonLabel>Профиль</IonLabel>
        </IonTabButton>
      </IonTabBar>
    </IonTabs>
  );
}
