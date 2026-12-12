import {
  IonButton, IonButtons, IonCheckbox, IonContent, IonHeader, IonIcon, IonInput, IonItem,
  IonLabel, IonList, IonListHeader, IonNote, IonPage, IonSelect, IonSelectOption, IonSpinner,
  IonTextarea, IonToolbar, useIonRouter, useIonToast, useIonViewWillEnter,
} from "@ionic/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cameraOutline } from "ionicons/icons";
import { useRef, useState, type FormEvent } from "react";
import { SectionTitle } from "../../../shared/components/SectionTitle";
import { useAuthStore } from "../../../shared/stores/auth";
import {
  createDiaryEntry, fetchDiaryPlants, fetchDiaryReferences, uploadDiaryPhoto,
  type DiaryEntryKind, type DiaryEntryWrite,
} from "../api";
import "../diary.css";
import { DiaryError, entryKindOptions, formatDiaryDate } from "../presentation";
// build: K7D4B7
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
function today(): string {
  const now = new Date();
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
function fileProblem(file: File | null): string | null {
  if (!file) return null;
  if (!IMAGE_TYPES.includes(file.type)) return "Выберите изображение JPEG, PNG или WebP.";
  if (file.size > MAX_FILE_SIZE) return "Размер фотографии не должен превышать 10 МиБ.";
  return null;
}
/**
 * Запись наблюдения (SC-3, SC-4): дата, растение, тип записи, условные поля
 * ухода/фенофазы, фото, комментарий и отметка о проблеме.
 */
export function DiaryFormPage() {
  const user = useAuthStore((state) => state.user);
  const router = useIonRouter();
  const queryClient = useQueryClient();
  const [toast] = useIonToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);
  const [plant, setPlant] = useState<number | null>(null);
  const [kind, setKind] = useState<DiaryEntryKind>("observation");
  const [eventDate, setEventDate] = useState(today);
  const [comment, setComment] = useState("");
  const [height, setHeight] = useState("");
  const [careType, setCareType] = useState<number | null>(null);
  const [fertilizer, setFertilizer] = useState<number | null>(null);
  const [phenophase, setPhenophase] = useState<number | null>(null);
  const [hasProblem, setHasProblem] = useState(false);
  const [problemType, setProblemType] = useState("");
  const [photo, setPhoto] = useState<{ file_key: string; preview_key: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const plants = useQuery({
    networkMode: "always",
    queryKey: ["diary", user?.id, "plants"],
    queryFn: ({ signal }) => fetchDiaryPlants(signal),
    enabled: !!user,
  });
  const references = useQuery({
    networkMode: "always",
    queryKey: ["diary", user?.id, "references"],
    queryFn: ({ signal }) => fetchDiaryReferences(signal),
    enabled: !!user,
  });
  useIonViewWillEnter(() => {
    if (!user) return;
    void plants.refetch();
    void references.refetch();
  }, [user, plants.refetch, references.refetch]);
  const mutation = useMutation({
    networkMode: "always",
    mutationFn: (payload: DiaryEntryWrite) => createDiaryEntry(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["diary", user?.id] });
      void toast({ message: "Запись сохранена", duration: 2000, color: "success" });
      router.push("/diary", "back", "pop");
    },
    onSettled: () => { submitting.current = false; },
  });
  const busy = mutation.isPending || uploading;
  const selectedPlant = plant ?? plants.data?.[0]?.id ?? null;
  const handlePhoto = async (file: File | null) => {
    const problem = fileProblem(file);
    if (problem) { setErrors([problem]); return; }
    if (!file) return;
    setErrors([]);
    setUploading(true);
    try {
      setPhoto(await uploadDiaryPhoto(file));
    } catch (error) {
      setErrors([error instanceof Error ? error.message : "Не удалось загрузить фотографию."]);
    } finally {
      setUploading(false);
    }
  };
  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (submitting.current || busy || selectedPlant === null) return;
    const problems: string[] = [];
    if (!eventDate) problems.push("Укажите дату события.");
    if (kind === "care" && careType === null) problems.push("Выберите тип ухода.");
    if (kind === "care" && !photo) problems.push("Для записи об уходе нужно прикрепить фотографию.");
    if (kind === "phenophase" && phenophase === null) problems.push("Выберите новую фенофазу.");
    if (hasProblem && !problemType.trim()) problems.push("Опишите проблему с растением.");
    if (comment.length > 2000) problems.push("Комментарий не должен превышать 2000 символов.");
    const heightValue = height.trim() === "" ? null : Number(height.replace(",", "."));
    if (heightValue !== null && (!Number.isFinite(heightValue) || heightValue <= 0 || heightValue > 999)) {
      problems.push("Высота должна быть числом от 0 до 999 см или оставаться пустой.");
    }
    setErrors(problems);
    mutation.reset();
    if (problems.length) return;
    submitting.current = true;
    mutation.mutate({
      plant: selectedPlant,
      entry_kind: kind,
      event_date: eventDate,
      comment: comment.trim(),
      has_problem: hasProblem,
      problem_type: hasProblem ? problemType.trim() : "",
      ...(heightValue !== null ? { height_cm: heightValue.toFixed(2) } : {}),
      ...(kind === "care" && careType !== null ? { care_type: careType } : {}),
      ...(kind === "care" && fertilizer !== null ? { fertilizer } : {}),
      ...(kind === "phenophase" && phenophase !== null ? { phenophase } : {}),
      ...(photo ? { photos: [photo] } : {}),
    });
  };
  const unavailable = plants.isError || references.isError || !plants.data?.length;
  return (
    <IonPage>
      <IonHeader>
        <IonToolbar color="primary">
          <IonButtons slot="start">
            <IonButton routerLink="/diary" routerDirection="back">Назад</IonButton>
          </IonButtons>
          <SectionTitle title="Новая запись" />
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <form onSubmit={handleSubmit} noValidate>
          {plants.isPending && (
            <div className="ion-padding" role="status"><IonSpinner name="crescent" aria-label="Загрузка данных" /></div>
          )}
          {plants.isError && <DiaryError error={plants.error} retry={() => void plants.refetch()} />}
          {references.isError && <DiaryError error={references.error} retry={() => void references.refetch()} />}
          {!plants.isPending && !plants.isError && !plants.data?.length && (
            <div className="ion-padding" role="alert">
              <IonNote color="danger">За вами не закреплено ни одного растения. Обратитесь к учителю.</IonNote>
            </div>
          )}
          <IonList inset>
            <IonListHeader><IonLabel>Что наблюдаем</IonLabel></IonListHeader>
            <IonItem>
              <IonSelect label="Растение *" labelPlacement="stacked" interface="popover"
                value={selectedPlant ?? ""} disabled={busy || unavailable}
                cancelText="Отмена" okText="Выбрать"
                onIonChange={(event) => setPlant(Number(event.detail.value))}>
                {(plants.data ?? []).map((item) => (
                  <IonSelectOption key={item.id} value={item.id}>{item.name}</IonSelectOption>
                ))}
              </IonSelect>
            </IonItem>
            <IonItem>
              <IonInput label="Дата события *" labelPlacement="stacked" type="date" required
                value={eventDate} disabled={busy}
                onIonInput={(event) => setEventDate(event.detail.value ?? "")} />
            </IonItem>
            <IonItem>
              <IonSelect label="Тип записи *" labelPlacement="stacked" interface="popover"
                value={kind} disabled={busy} cancelText="Отмена" okText="Выбрать"
                onIonChange={(event) => setKind(event.detail.value as DiaryEntryKind)}>
                {entryKindOptions.map((option) => (
                  <IonSelectOption key={option.value} value={option.value}>{option.label}</IonSelectOption>
                ))}
              </IonSelect>
            </IonItem>
            <IonItem>
              <IonInput label="Высота растения, см" labelPlacement="stacked" type="number"
                inputmode="decimal" min={0} max={999} step="any" value={height} disabled={busy}
                onIonInput={(event) => setHeight(event.detail.value ?? "")} />
            </IonItem>
          </IonList>
          {kind === "care" && (
            <IonList inset>
              <IonListHeader><IonLabel>Уход</IonLabel></IonListHeader>
              <IonItem>
                <IonSelect label="Тип ухода *" labelPlacement="stacked" interface="popover"
                  value={careType ?? ""} disabled={busy} cancelText="Отмена" okText="Выбрать"
                  onIonChange={(event) => setCareType(Number(event.detail.value))}>
                  {(references.data?.careTypes ?? []).map((item) => (
                    <IonSelectOption key={item.id} value={item.id}>{item.name}</IonSelectOption>
                  ))}
                </IonSelect>
              </IonItem>
              <IonItem>
                <IonSelect label="Удобрение" labelPlacement="stacked" interface="popover"
                  value={fertilizer ?? "none"} disabled={busy} cancelText="Отмена" okText="Выбрать"
                  onIonChange={(event) => setFertilizer(event.detail.value === "none" ? null : Number(event.detail.value))}>
                  <IonSelectOption value="none">Без удобрения</IonSelectOption>
                  {(references.data?.fertilizers ?? []).map((item) => (
                    <IonSelectOption key={item.id} value={item.id}>{item.name}</IonSelectOption>
                  ))}
                </IonSelect>
              </IonItem>
              <IonItem>
                <IonLabel className="ion-text-wrap">
                  <p>Фотография *</p>
                  <IonNote>JPEG, PNG или WebP, не более 10 МиБ.</IonNote>
                </IonLabel>
              </IonItem>
              <IonItem>
                <input ref={fileInput} type="file" accept={IMAGE_TYPES.join(",")} disabled={busy}
                  onChange={(event) => void handlePhoto(event.currentTarget.files?.[0] ?? null)} />
              </IonItem>
              {uploading && <IonItem lines="none"><IonNote>Загрузка фотографии…</IonNote></IonItem>}
              {photo && (
                <IonItem lines="none">
                  <img className="diary-preview" src={photo.preview_key} alt="Загруженная фотография" />
                </IonItem>
              )}
            </IonList>
          )}
          {kind === "phenophase" && (
            <IonList inset>
              <IonListHeader><IonLabel>Смена фенофазы</IonLabel></IonListHeader>
              <IonItem>
                <IonSelect label="Новая фенофаза *" labelPlacement="stacked" interface="popover"
                  value={phenophase ?? ""} disabled={busy} cancelText="Отмена" okText="Выбрать"
                  onIonChange={(event) => setPhenophase(Number(event.detail.value))}>
                  {(references.data?.phenophases ?? []).map((item) => (
                    <IonSelectOption key={item.id} value={item.id}>{item.name}</IonSelectOption>
                  ))}
                </IonSelect>
              </IonItem>
            </IonList>
          )}
          <IonList inset>
            <IonListHeader><IonLabel>Состояние и комментарий</IonLabel></IonListHeader>
            <IonItem lines={hasProblem ? "full" : "none"}>
              <IonCheckbox checked={hasProblem} disabled={busy} labelPlacement="end"
                onIonChange={(event) => setHasProblem(event.detail.checked)}>
                Есть проблема с растением
              </IonCheckbox>
            </IonItem>
            {hasProblem && (
              <IonItem>
                <IonInput label="Что случилось *" labelPlacement="stacked" maxlength={255} required
                  placeholder="Например: пожелтели листья" value={problemType} disabled={busy}
                  onIonInput={(event) => setProblemType(event.detail.value ?? "")} />
              </IonItem>
            )}
            <IonItem>
              <IonTextarea label="Комментарий" labelPlacement="stacked" autoGrow maxlength={2000}
                placeholder="Что изменилось с прошлого раза" value={comment} disabled={busy}
                onIonInput={(event) => setComment(event.detail.value ?? "")} />
            </IonItem>
          </IonList>
          <div className="ion-padding">
            {errors.length > 0 && (
              <div role="alert">
                <IonNote color="danger">
                  <strong>Проверьте заполнение:</strong>
                  <ul>{errors.map((error) => <li key={error}>{error}</li>)}</ul>
                </IonNote>
              </div>
            )}
            {mutation.isError && <DiaryError error={mutation.error} />}
            <IonButton type="submit" expand="block" disabled={busy || unavailable}>
              {busy ? <><IonSpinner name="dots" /> Сохранение…</> : <><IonIcon aria-hidden="true" icon={cameraOutline} slot="start" />Сохранить запись</>}
            </IonButton>
            <IonNote className="hint hint--button">
              Запись от {formatDiaryDate(eventDate)} появится в ленте дневника.
            </IonNote>
            <IonButton expand="block" fill="clear" color="medium" routerLink="/diary" routerDirection="back" disabled={busy}>
              Отмена
            </IonButton>
          </div>
        </form>
      </IonContent>
    </IonPage>
  );
}