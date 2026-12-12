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
  useIonRouter,
} from "@ionic/react";
import { IonReactRouter } from "@ionic/react-router";
import { bookOutline, leafOutline, peopleOutline, personOutline, schoolOutline, waterOutline } from "ionicons/icons";
import { useEffect, useState } from "react";
import { matchPath, Navigate, Route, useLocation } from "react-router-dom";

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
import { ProtectedRoute } from "./ProtectedRoute";

setupIonicReact({ mode: "md" });

const nonTabRoutePatterns = [
  "/map",
  "/public/plants/:id",
  "/login",
  "/register/teacher",
  "/register/student/:inviteUuid",
];

function TabsCatchallRedirect() {
  const { pathname } = useLocation();
  if (nonTabRoutePatterns.some((pattern) => matchPath(pattern, pathname))) return null;
  return <Navigate to="/plants" replace />;
}

/** 
 * Выносим роутинг в отдельный компонент, чтобы использовать useIonRouter.
 * Это позволяет очищать стек навигации при выходе из системы.
 */
function AppRoutes() {
  const [wateringTabPress, setWateringTabPress] = useState(0);
  const bootstrap = useAuthStore((state) => state.bootstrap);
  const user = useAuthStore((state) => state.user);
  const status = useAuthStore((state) => state.status); // Добавили отслеживание статуса
  const router = useIonRouter(); // Инициализируем роутер Ionic

  // Если пользователь разлогинился (статус guest), принудительно чистим стек
  useEffect(() => {
    if (status === 'guest') {
      router.push('/login', 'root');
    }
  }, [status, router]);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  const schedules = useSchedules();
  const wateringToday = schedules.data?.filter((item) => item.status === "watering_today").length ?? 0;
  const isStaff = user?.role === "teacher" || user?.role === "admin";

  return (
    <IonRouterOutlet>
      <Route path="/map" element={<PublicMapPage />} />
      <Route path="/public/plants/:id" element={<PublicPlantPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register/teacher" element={<TeacherRegisterPage />} />
      <Route path="/register/student/:inviteUuid" element={<StudentRegisterPage />} />
      
      <Route
        path="*"
        element={
          <ProtectedRoute>
            {/* key={user?.id ?? 'guest'} сбрасывает кэш вкладок при смене пользователя */}
            <IonTabs key={user?.id ?? 'guest'}>
              <IonRouterOutlet>
                <Route path="/plants" element={<PlantsPage />} />
                <Route path="/plants/new" element={<PlantFormPage />} />
                <Route path="/plants/requests" element={<PlantRequestsPage />} />
                <Route path="/plants/requests/new" element={<PlantRequestFormPage />} />
                <Route path="/plants/:id/edit" element={<PlantFormPage />} />
                <Route path="/plants/:id" element={<PlantDetailPage />} />
                
                <Route path="/watering" element={<LiveWateringPage tabPress={wateringTabPress} />} />
                
                <Route path="/diary" element={isStaff ? <TeacherJournalPage /> : <DiaryPage />} />
                <Route path="/diary/new" element={isStaff ? <TeacherJournalPage /> : <DiaryFormPage />} />
                <Route path="/diary/teacher" element={isStaff ? <TeacherJournalPage /> : <DiaryPage />} />

                <Route path="/teachers" element={<TeachersPage />} />
                <Route path="/teachers/:id" element={<TeacherDetailPage />} />
                <Route path="/schools" element={<SchoolsPage />} />
                <Route path="/schools/:id" element={<SchoolDetailPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/" element={<Navigate to="/plants" replace />} />
                <Route path="*" element={<TabsCatchallRedirect />} />
              </IonRouterOutlet>

              <IonTabBar slot="bottom">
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
          </ProtectedRoute>
        }
      />
    </IonRouterOutlet>
  );
}

export function App() {
  return (
    <IonApp>
      <IonReactRouter>
        <AppRoutes />
      </IonReactRouter>
    </IonApp>
  );
}