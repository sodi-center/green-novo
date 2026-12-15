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
import { useEffect } from "react";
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

// Маршруты верхнего уровня вне кабинета (IonTabs). Держать синхронно со списком
// Route перед catchall "*" ниже: IonRouterOutlet не размонтирует покинутые
// страницы, а держит их в стеке для жеста «назад». Поэтому у авторизованного
// пользователя, пришедшего из кабинета, IonTabs продолжает рендериться в фоне
// вместе с публичной страницей — и catchall табов без этого списка перехватывал
// бы /map и прочие внешние пути, отбрасывая пользователя на /plants. Публичная
// страница размонтировалась на полпути, а браузер отменял её in-flight запросы
// (в Firefox — NS_BINDING_ABORTED у GET /api/v1/plants/map/).
const nonTabRoutePatterns = [
  "/map",
  "/public/plants/:id",
  "/login",
  "/register/teacher",
  "/register/student/:inviteUuid",
];

/**
 * Запасной маршрут кабинета: неизвестный внутренний путь → /plants.
 * Внешние (публичные) пути не перехватываем — см. комментарий выше.
 */
function TabsCatchallRedirect() {
  const { pathname } = useLocation();
  if (nonTabRoutePatterns.some((pattern) => matchPath(pattern, pathname))) return null;
  return <Navigate to="/plants" replace />;
}

export function App() {
  const [wateringTabPress, setWateringTabPress] = useState(0);
  const bootstrap = useAuthStore((state) => state.bootstrap);
  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  return (
    <IonApp>
      <IonReactRouter>
        <IonRouterOutlet>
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
 */
function AppTabs() {
  const location = useLocation();
  const user = useAuthStore((state) => state.user);
  const schedules = useSchedules();
  const wateringToday = schedules.data?.filter((item) => item.status === "watering_today").length ?? 0;
  const isStaff = user?.role === "teacher" || user?.role === "admin";
  // Публичные зоны без кабинета: таббар не показываем.
  const hideTabBar = location.pathname === "/map" || location.pathname.startsWith("/public");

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
        <Route path="/watering" element={<ProtectedRoute><LiveWateringPage /></ProtectedRoute>} />

        {/* АВТОМАТИЧЕСКИЙ РОУТИНГ ДЛЯ ДНЕВНИКА (от команды 4) */}
        <Route path="/diary" element={<ProtectedRoute>{isStaff ? <TeacherJournalPage /> : <DiaryPage />}</ProtectedRoute>} />
        <Route path="/diary/new" element={<ProtectedRoute>{isStaff ? <TeacherJournalPage /> : <DiaryFormPage />}</ProtectedRoute>} />
        <Route path="/diary/teacher" element={<ProtectedRoute>{isStaff ? <TeacherJournalPage /> : <DiaryPage />}</ProtectedRoute>} />

        <Route path="/teachers" element={<ProtectedRoute><TeachersPage /></ProtectedRoute>} />
        <Route path="/teachers/:id" element={<ProtectedRoute><TeacherDetailPage /></ProtectedRoute>} />
        <Route path="/schools" element={<ProtectedRoute><SchoolsPage /></ProtectedRoute>} />
        <Route path="/schools/:id" element={<ProtectedRoute><SchoolDetailPage /></ProtectedRoute>} />
        <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
        <Route path="/" element={<Navigate to="/plants" replace />} />
        <Route path="*" element={<Navigate to="/plants" replace />} />
      </IonRouterOutlet>

      <IonTabBar slot="bottom" className={hideTabBar ? "ion-hide" : undefined}>
        <IonTabButton tab="plants" href="/plants">
          <IonIcon aria-hidden="true" icon={leafOutline} />
          <IonLabel>Растения</IonLabel>
        </IonTabButton>
        <IonTabButton tab="watering" href="/watering">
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
