import {
  IonBackButton, IonBadge, IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonInput,
  IonItem, IonLabel, IonList, IonListHeader, IonNote, IonPage, IonSpinner, IonTextarea,
  IonTitle, IonToolbar, useIonAlert, useIonToast, useIonViewWillEnter,
} from "@ionic/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { chatbubblesOutline, timeOutline, warningOutline } from "ionicons/icons";
import { useState } from "react";
import { useParams } from "react-router-dom";

import { buildBotLink, requestBotLinkCode } from "../../../shared/api/bot";
import type { PlantHistoryEntry, UserRef } from "../../../shared/api/types";
import { EmptyState } from "../../../shared/components/EmptyState";
import { useAuthStore } from "../../../shared/stores/auth";
import { actOnPlant, fetchLatestModerationReason, fetchPlant, fetchPlantHistory, type PlantAction } from "../api";
import { PhotoGallery } from "../PhotoGallery";
import { formatDate, formatDateOnly, moderationReasonText, PlantError, publicationLabels, roleLabels, StatusBadge } from "../presentation";
import { ReplacementRequestAction } from "../ReplacementRequestAction";

const historyLabels: Record<string, string> = {
  name: "Название", species: "Вид (ID)", status: "Состояние (ID)", phenophase: "Фенофаза (ID)",
  latitude: "Широта", longitude: "Долгота", publication_status: "Публикация", archived_at: "Архив",
  moderation_reason: "Причина отклонения", request_status: "Решение по заявке",
  request_decision_reason: "Причина решения по заявке",
};

function historyValue(entry: PlantHistoryEntry, value: string): string {
  if (!value) return "—";
  if (entry.field === "publication_status") return publicationLabels[value as keyof typeof publicationLabels] ?? value;
  if (entry.field === "archived_at") return formatDate(value);
  if (entry.field === "request_status") return ({ pending: "На рассмотрении", approved: "Одобрено", rejected: "Отклонено" })[value] ?? value;
  if (entry.field === "moderation_reason") return moderationReasonText(value);
  return value;
}

function responsibleUserText(user: UserRef): string {
  return user.name ? `${user.name} (${user.username})` : user.username;
}

export function PlantDetailPage() {
  const { id } = useParams<{ id: string }>();
  const user = useAuthStore((state) => state.user);
  const staff = user?.role === "teacher" || user?.role === "admin";
  const queryClient = useQueryClient();
  const [confirm] = useIonAlert();
  const [toast] = useIonToast();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [comment, setComment] = useState("");
  const [historyPage, setHistoryPage] = useState(1);
  const plant = useQuery({
    networkMode: "always",
    queryKey: ["plants", user?.id, "detail", Number(id), staff],
    queryFn: ({ signal }) => fetchPlant(Number(id), staff, signal), enabled: !!user,
  });
  const history = useQuery({
    networkMode: "always",
    queryKey: ["plants", user?.id, "history", id, historyPage, staff],
    queryFn: ({ signal }) => fetchPlantHistory(Number(id), staff, historyPage, signal),
    enabled: !!plant.data && !plant.isError && plant.data.publication_status === "published",
  });
  const rejection = useQuery({
    networkMode: "always",
    queryKey: ["plants", user?.id, "rejection", Number(id), staff],
    queryFn: ({ signal }) => fetchLatestModerationReason(Number(id), staff, signal),
    enabled: !!plant.data && !plant.isError && plant.data.publication_status === "draft",
  });
  useIonViewWillEnter(() => {
    if (user) {
      void plant.refetch();
      if (plant.data && !plant.isError && plant.data.publication_status === "published") void history.refetch();
      if (plant.data && !plant.isError && plant.data.publication_status === "draft") void rejection.refetch();
    }
  }, [user, plant.refetch, plant.data, plant.isError, history.refetch, rejection.refetch]);
  const mutation = useMutation({
    networkMode: "always",
    mutationFn: (action: PlantAction) => actOnPlant(Number(id), action, action === "reject" ? { reason: reason.trim(), comment: comment.trim() } : undefined),
    onSuccess: async (updated, action) => {
      queryClient.setQueryData(["plants", user?.id, "detail", Number(id), staff], updated);
      setRejecting(false); setReason(""); setComment(""); setHistoryPage(1);
      await queryClient.invalidateQueries({ queryKey: ["plants", user?.id] });
      void toast({ message: ({ submit: "Отправлено на модерацию", publish: "Растение опубликовано", reject: "Возвращено в черновики", archive: "Растение архивировано", restore: "Растение восстановлено" })[action], duration: 2500, color: "success" });
    },
    onError: async () => { await queryClient.invalidateQueries({ queryKey: ["plants", user?.id] }); },
  });
  const changeArchive = (action: "archive" | "restore") => void confirm({
    header: action === "archive" ? "Архивировать растение?" : "Восстановить растение?",
    message: action === "archive" ? "Карточка исчезнет из активного списка. Её можно будет восстановить." : "Карточка вернётся в активный список с прежним статусом публикации.",
    buttons: [{ text: "Отмена", role: "cancel" }, { text: action === "archive" ? "Архивировать" : "Восстановить", handler: () => { if (!mutation.isPending) mutation.mutate(action); } }],
  });
  // «Спросить ассистента»: код привязки + вопрос о растении в deep-link бота Max
  // (link:<code>:ask:<plant_id>:<question>, см. shared/api/bot.ts). Переход в Max
  // той же вкладкой — window.location внутри колбэка после запроса кода
  // блокировщиками всплывающих окон не отсекается (в отличие от window.open).
  const assistant = useMutation({
    networkMode: "always",
    mutationFn: async ({ plantId, question }: { plantId: number; question: string }) => {
      const linkCode = await requestBotLinkCode();
      return buildBotLink(linkCode.code, { plantId, question });
    },
    onSuccess: (link) => { window.location.href = link; },
    onError: async () => {
      await queryClient.invalidateQueries({ queryKey: ["plants"] });
      void toast({ message: "Не удалось получить код привязки. Попробуйте ещё раз.", duration: 2500, color: "danger" });
    },
  });
  const askAssistant = () => {
    if (!data || assistant.isPending) return;
    const defaultQuestion = data.species ? `Как ухаживать за «${data.species.name}»?` : "Как ухаживать за этим растением?";
    void confirm({
      header: "Спросить ассистента",
      message: "Вопрос уйдёт боту в Max вместе с кодом привязки аккаунта (аккаунт привяжется автоматически).",
      inputs: [{ name: "question", type: "text", value: defaultQuestion, placeholder: "Например: как часто поливать?" }],
      buttons: [
        { text: "Отмена", role: "cancel" },
        {
          text: "Открыть в Max",
          handler: ({ question }) => {
            const text = String(question ?? "").trim();
            if (!text) {
              void toast({ message: "Введите вопрос", duration: 1500, color: "warning" });
              return false; // алерт остаётся открытым
            }
            assistant.mutate({ plantId: data.id, question: text });
            return true;
          },
        },
      ],
    });
  };
  const data = plant.data;
  const transientError = isAxiosError(plant.error) && (!plant.error.response || plant.error.response.status >= 500);
  const moderationComplete = data?.publication_status === "published";
  const fields: [string, string][] = data ? [
    ["Школа", data.school.name], ["Проект", data.project?.name ?? "Не указан"],
    ["Вид", data.species?.name ?? "Вид не подтверждён"], ["Латинское название", data.species?.latin_name || "Не указано"],
    ["Фенофаза", data.phenophase?.name ?? "Не указана"], ["Ответственный", data.responsible_user ? responsibleUserText(data.responsible_user) : "Не назначен"],
    ["Описание места", data.place_description], ["Координаты", `${data.latitude}, ${data.longitude}`],
    ["Дата посадки", formatDateOnly(data.planting_date)], ["Последний полив (из журнала)", formatDate(data.last_watering_at)],
    ["Последнее кронирование", formatDateOnly(data.last_pruning_at)], ["Последнее удобрение (из дневника)", formatDate(data.last_fertilizing_at)],
    ["Тип почвы", data.soil_type || "Не указан"], ["Целевая влажность", data.soil_moisture_target_percent === null ? "Не указана" : `${data.soil_moisture_target_percent}%`],
    ["Учитывать прогноз погоды", data.use_weather_forecast ? "Да" : "Нет"],
    ["Создано", formatDate(data.created_at)], ["Обновлено", formatDate(data.updated_at)],
    ...(data.archived_at ? [["В архиве с", formatDate(data.archived_at)] as [string, string]] : []),
  ] : [];

  return (
    <IonPage>
      <IonHeader><IonToolbar color="primary">
        <IonButtons slot="start"><IonBackButton defaultHref="/plants" /></IonButtons>
        <IonTitle>Паспорт растения</IonTitle>
      </IonToolbar></IonHeader>
      <IonContent className="ion-padding">
        {plant.isPending && <div><IonSpinner aria-label="Загрузка паспорта" /></div>}
        {plant.isError && <PlantError error={plant.error} retry={() => void plant.refetch()} />}
        {data && (!plant.isError || transientError) && <>
          <div>
            <h1>{data.name}</h1><IonNote>Карточка №{data.id}</IonNote>
            <p><StatusBadge status={data.status} /> <IonBadge color="medium">{publicationLabels[data.publication_status]}</IonBadge>{data.archived_at && <> <IonBadge color="medium">В архиве</IonBadge></>}</p>
          </div>
          {data.publication_status === "draft" && rejection.data && <IonItem color="warning" lines="none" className="rounded mb-2">
            <IonIcon slot="start" icon={warningOutline} />
            <IonLabel className="ion-text-wrap" style={{ whiteSpace: "pre-wrap" }}>Возвращено на доработку: {moderationReasonText(rejection.data)}</IonLabel>
          </IonItem>}
          {data.publication_status === "draft" && rejection.isError && <PlantError error={rejection.error} retry={() => void rejection.refetch()} />}
          <IonList inset>{fields.map(([label, value]) => <IonItem key={label}><IonLabel className="ion-text-wrap"><p>{label}</p><h2>{value}</h2></IonLabel></IonItem>)}</IonList>
          <PhotoGallery key={`${user?.id}:${data.id}`} plant={data} />
          <div className="flex flex-col gap-2 py-2">
            {!data.archived_at && <IonButton fill="outline" disabled={assistant.isPending} onClick={askAssistant}><IonIcon aria-hidden="true" icon={chatbubblesOutline} slot="start" />Спросить ассистента</IonButton>}
            {!data.archived_at && moderationComplete && <ReplacementRequestAction key={`${user?.id}:${data.id}`} plantId={data.id} />}
            {!data.archived_at && (staff || data.publication_status === "draft") && <IonButton fill="outline" routerLink={`/plants/${data.id}/edit`} disabled={mutation.isPending}>Редактировать</IonButton>}
            {!data.archived_at && data.publication_status === "draft" && <IonButton expand="block" disabled={mutation.isPending} onClick={() => mutation.mutate("submit")}>Отправить на модерацию</IonButton>}
            {!data.archived_at && staff && data.publication_status === "pending" && <>
              <IonButton expand="block" disabled={mutation.isPending} onClick={() => mutation.mutate("publish")}>Одобрить публикацию</IonButton>
              <IonButton expand="block" fill="outline" color="danger" disabled={mutation.isPending} onClick={() => { setRejecting(!rejecting); mutation.reset(); }}>Отклонить</IonButton>
              {rejecting && <form onSubmit={(event) => { event.preventDefault(); if (reason.trim() && comment.trim() && !mutation.isPending) mutation.mutate("reject"); }}>
                <IonList inset>
                  <IonItem><IonInput label="Причина отклонения *" labelPlacement="stacked" required maxlength={500} value={reason} onIonInput={(event) => setReason(event.detail.value ?? "")} /></IonItem>
                  <IonItem><IonTextarea label="Комментарий автору *" labelPlacement="stacked" required maxlength={2000} autoGrow value={comment} onIonInput={(event) => setComment(event.detail.value ?? "")} /></IonItem>
                </IonList>
                <IonNote>Причина и комментарий обязательны и будут видны в истории.</IonNote>
                <IonButton type="submit" expand="block" color="danger" disabled={!reason.trim() || !comment.trim() || mutation.isPending}>Вернуть в черновики</IonButton>
              </form>}
            </>}
            {staff && <IonButton expand="block" fill="outline" color="medium" disabled={mutation.isPending} onClick={() => changeArchive(data.archived_at ? "restore" : "archive")}>{data.archived_at ? "Восстановить" : "Архивировать"}</IonButton>}
            {mutation.isError && <PlantError error={mutation.error} />}
          </div>
          {moderationComplete && <IonList inset>
            <IonListHeader><IonLabel>История изменений</IonLabel></IonListHeader>
            {history.isPending && <IonItem><IonSpinner aria-label="Загрузка истории" /></IonItem>}
            {history.isError && <PlantError error={history.error} retry={() => void history.refetch()} />}
            {!history.isError && history.data?.results.map((entry) => <IonItem key={entry.id}>
              <IonLabel className="ion-text-wrap"><h2>{historyLabels[entry.field] ?? entry.field}</h2>
                <p>{historyValue(entry, entry.old_value)} → {historyValue(entry, entry.new_value)}</p>
                <p>{formatDate(entry.created_at)} · {roleLabels[entry.user_role]}</p>
              </IonLabel>
            </IonItem>)}
            {!history.isError && history.data?.count === 0 && (
              <EmptyState compact icon={timeOutline} title="Изменений пока нет">
                <p>Изменений карточки ещё не было. Новые записи истории появятся здесь после правок.</p>
              </EmptyState>
            )}
          </IonList>}
          {moderationComplete && !!history.data?.count && <div className="flex items-center gap-2 py-2">
            <IonButton fill="outline" disabled={historyPage === 1 || history.isFetching} onClick={() => setHistoryPage(historyPage - 1)}>Предыдущие</IonButton>
            <IonNote>Страница {historyPage}</IonNote>
            <IonButton fill="outline" disabled={!history.data.next || history.isFetching} onClick={() => setHistoryPage(historyPage + 1)}>Следующие</IonButton>
          </div>}
        </>}
      </IonContent>
    </IonPage>
  );
}
