import {
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonPage,
  IonToolbar,
  useIonAlert,
  useIonRouter,
  useIonToast,
} from "@ionic/react";
import { useMutation } from "@tanstack/react-query";
import { chatbubblesOutline, logOutOutline, personOutline, removeCircleOutline, schoolOutline } from "ionicons/icons";

import { buildBotLink, requestBotLinkCode, unlinkBot } from "../../../shared/api/bot";
import { EmptyState } from "../../../shared/components/EmptyState";
import { SectionTitle } from "../../../shared/components/SectionTitle";
import { useAuthStore } from "../../../shared/stores/auth";

/**
 * Раздел «Профиль»: идентификатор пользователя и контекст роли — у школьника
 * его классы/группы, у учителя школы с признаком «ответственный».
 */
export function ProfilePage() {
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const router = useIonRouter();
  const [confirm] = useIonAlert();
  const [toast] = useIonToast();

  // Сначала редирект на логин, затем сброс состояния: оба обновления попадают
  // в один коммит React — страница логина монтируется одновременно с
  // размонтированием профиля. Если сначала сбросить состояние, профиль
  // размонтируется отдельным коммитом и до монтирования логина экран на
  // кадр-два остаётся пустым («моргание» при выходе).
  const confirmLogoutAction = () => {
    router.navigateRoot("/login");
    logout();
  };

  const askLogout = () =>
    void confirm({
      header: "Выход",
      message: "Выйти из системы?",
      buttons: [
        { text: "Отмена", role: "cancel" },
        { text: "Выйти", role: "destructive", handler: confirmLogoutAction },
      ],
    });

  const linkCode = useMutation({
    mutationFn: requestBotLinkCode,
    onSuccess: ({ code, ttl_seconds }) => {
      void confirm({
        header: "Код привязки бота",
        message:
          `Ваш код: ${code} — действует ${Math.round(ttl_seconds / 60)} мин. ` +
          "«Открыть в Max» привяжет аккаунт автоматически; код можно ввести боту и вручную.",
        buttons: [
          {
            text: "Скопировать код",
            handler: () => {
              void navigator.clipboard.writeText(code);
              void toast({ message: "Код скопирован", duration: 1500, color: "primary" });
              return false; // алерт остаётся открытым
            },
          },
          { text: "Открыть в Max", handler: () => { window.location.href = buildBotLink(code); } },
          { text: "Закрыть", role: "cancel" },
        ],
      });
    },
    onError: () => {
      void toast({
        message: "Не удалось получить код привязки. Проверьте соединение и попробуйте ещё раз.",
        duration: 2500,
        color: "danger",
      });
    },
  });

  const unlink = useMutation({
    mutationFn: unlinkBot,
    onSuccess: () => {
      void toast({ message: "Бот Max отвязан", duration: 2500, color: "success" });
    },
    onError: () => {
      void toast({ message: "Не удалось отвязать бота", duration: 2500, color: "danger" });
    },
  });

  const askUnlink = () =>
    void confirm({
      header: "Отвязать бота",
      message: "Бот потеряет доступ к данным вашей учётной записи. Привязать можно будет заново в любое время.",
      buttons: [
        { text: "Отмена", role: "cancel" },
        { text: "Отвязать", role: "destructive", handler: () => unlink.mutate() },
      ],
    });

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar color="primary">
          <SectionTitle title="Профиль" />
        </IonToolbar>
      </IonHeader>
      <IonContent className="ion-padding">
        {user && (
          <>
            <IonList inset>
              <IonItem>
                <IonIcon aria-hidden="true" icon={personOutline} color="medium" slot="start" />
                <IonLabel>
                  <h2>{user.username}</h2>
                  <p>{user.role_display}</p>
                </IonLabel>
              </IonItem>
              {user.role === "student" && user.profile.classes.length === 0 && (
                <EmptyState compact icon={schoolOutline} title="Классов пока нет">
                  <p>Вы не привязаны ни к одному классу. Перейдите по ссылке приглашения учителя, чтобы подключиться.</p>
                </EmptyState>
              )}
              {user.role === "teacher" && user.profile.schools.length === 0 && (
                <EmptyState compact icon={schoolOutline} title="Школ пока нет">
                  <p>Вы не закреплены ни за одной школой. Когда администратор или ответственный добавит вас, школа появится здесь.</p>
                </EmptyState>
              )}
              {user.profile.classes.map((c) => (
                <IonItem key={c.id}>
                  <IonIcon aria-hidden="true" icon={schoolOutline} color="medium" slot="start" />
                  <IonLabel>
                    <h2>{`${c.name} — ${c.school.name}`}</h2>
                    <p>
                      {c.teacher
                        ? `Учитель: ${c.teacher.name ?? c.teacher.username}`
                        : "Учитель не назначен"}
                    </p>
                  </IonLabel>
                </IonItem>
              ))}
              {user.profile.schools.map((s) => (
                <IonItem key={s.id}>
                  <IonIcon aria-hidden="true" icon={schoolOutline} color="medium" slot="start" />
                  <IonLabel>
                    <h2>{s.name}</h2>
                    <p>{s.is_responsible ? "Ответственный учитель школы" : "Школа"}</p>
                  </IonLabel>
                </IonItem>
              ))}
            </IonList>

            <IonButton
              expand="block"
              fill="outline"
              disabled={linkCode.isPending}
              onClick={() => linkCode.mutate()}
            >
              <IonIcon aria-hidden="true" icon={chatbubblesOutline} slot="start" />
              Ассистент в Max: привязать
            </IonButton>
            <IonButton
              expand="block"
              fill="outline"
              color="medium"
              disabled={unlink.isPending}
              onClick={askUnlink}
            >
              <IonIcon aria-hidden="true" icon={removeCircleOutline} slot="start" />
              Отвязать бота
            </IonButton>

            <IonButton expand="block" color="danger" onClick={askLogout}>
              <IonIcon aria-hidden="true" icon={logOutOutline} slot="start" />
              Выйти из системы
            </IonButton>
          </>
        )}
      </IonContent>
    </IonPage>
  );
}
