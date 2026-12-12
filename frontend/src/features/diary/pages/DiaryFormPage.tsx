<<<<<<< HEAD
import { IonButton, IonButtons, IonCheckbox, IonContent, IonHeader, IonIcon, IonInput, IonItem, IonLabel, IonList, IonListHeader, IonNote, IonPage, IonSelect, IonSelectOption, IonSpinner, IonTextarea, IonToolbar, useIonRouter, useIonToast, useIonViewWillEnter } from '@ionic/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { cameraOutline } from 'ionicons/icons';
import { useRef, useState, type FormEvent } from 'react';
import { diaryApi } from '../api';
import '../diary.css';

// build: K7D4B7

export const DiaryFormPage = () => {
=======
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
>>>>>>> 42df02362854c6961e09dce1fa9aa9416c13a7e3
  const router = useIonRouter();
  const queryClient = useQueryClient();
  const [toast] = useIonToast();
  const fileInput = useRef<HTMLInputElement>(null);
<<<<<<< HEAD

  const [plant, setPlant] = useState<string>('');
  const [kind, setKind] = useState<string>('observation');
  const [eventDate, setEventDate] = useState(new Date().toISOString().split('T')[0]);
  const [comment, setComment] = useState('');
  const [careType, setCareType] = useState<string>('');
  const [fertilizer, setFertilizer] = useState<string>('');
  const [phenophase, setPhenophase] = useState<string>('');
  const [hasProblem, setHasProblem] = useState(false);
  const [problemType, setProblemType] = useState('');
  const [photoKey, setPhotoKey] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const plantsQuery = useQuery({ queryKey: ['diary', 'plants'], queryFn: () => diaryApi.getPlants() });
  const careTypesQuery = useQuery({ queryKey: ['diary', 'careTypes'], queryFn: () => diaryApi.getCareTypes() });
  const fertilizersQuery = useQuery({ queryKey: ['diary', 'fertilizers'], queryFn: () => diaryApi.getFertilizers() });
  const phenophasesQuery = useQuery({ queryKey: ['diary', 'phenophases'], queryFn: () => diaryApi.getPhenophases() });

  useIonViewWillEnter(() => {
    if (plantsQuery.data?.length && !plant) setPlant(plantsQuery.data[0].id.toString());
    if (careTypesQuery.data?.length && !careType) setCareType(careTypesQuery.data[0].id.toString());
    if (fertilizersQuery.data?.length && !fertilizer) setFertilizer(fertilizersQuery.data[0].id.toString());
    if (phenophasesQuery.data?.length && !phenophase) setPhenophase(phenophasesQuery.data[0].id.toString());
  });

  const handlePhoto = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const res = await diaryApi.uploadPhoto(file);
      setPhotoKey(res.file_key);
      void toast({ message: 'Фото загружено', duration: 1500, color: 'success' });
    } catch (e: any) {
      void toast({ message: 'Ошибка загрузки фото', duration: 2000, color: 'danger' });
=======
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
>>>>>>> 42df02362854c6961e09dce1fa9aa9416c13a7e3
    } finally {
      setUploading(false);
    }
  };
<<<<<<< HEAD

  const mutation = useMutation({
    mutationFn: (payload: any) => diaryApi.createEntry(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['diary'] });
      void toast({ message: 'Запись сохранена', duration: 2000, color: 'success' });
      router.push('/diary', 'back', 'pop');
    },
    onError: () => {
      void toast({ message: 'Ошибка при сохранении', duration: 2000, color: 'danger' });
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!plant) return void toast({ message: 'Выберите растение', duration: 1500, color: 'warning' });

    const payload: any = {
      plant: Number(plant),
      entry_kind: kind,
      event_date: eventDate,
      comment,
      has_problem: hasProblem,
      problem_type: hasProblem ? problemType : '',
    };

    if (kind === 'care') {
      payload.care_type = Number(careType);
      if (fertilizer) payload.fertilizer = Number(fertilizer);
      if (photoKey) payload.photos = [{ file_key: photoKey, preview_key: photoKey }];
    }
    if (kind === 'phenophase') payload.phenophase = Number(phenophase);

    mutation.mutate(payload);
=======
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
>>>>>>> 42df02362854c6961e09dce1fa9aa9416c13a7e3
  };
  const unavailable = plants.isError || references.isError || !plants.data?.length;
  return (
    <IonPage>
      <IonHeader>
        <IonToolbar color="primary">
          <IonButtons slot="start">
<<<<<<< HEAD
            <IonButton onClick={() => router.push('/diary', 'back', 'pop')}>Назад</IonButton>
          </IonButtons>
          <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 600 }}>Новая запись</h2>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <form onSubmit={handleSubmit}>
          <IonList inset>
            <IonListHeader><IonLabel>Что наблюдаем</IonLabel></IonListHeader>
            <IonItem>
              <IonSelect label="Растение *" labelPlacement="stacked" value={plant} onIonChange={(e) => setPlant(e.detail.value)}>
                {(plantsQuery.data || []).map(p => <IonSelectOption key={p.id} value={p.id.toString()}>{p.name}</IonSelectOption>)}
              </IonSelect>
            </IonItem>
            <IonItem>
              <IonInput label="Дата *" labelPlacement="stacked" type="date" value={eventDate} onIonInput={(e) => setEventDate(e.detail.value!)} />
            </IonItem>
            <IonItem>
              <IonSelect label="Тип записи *" labelPlacement="stacked" value={kind} onIonChange={(e) => setKind(e.detail.value)}>
                <IonSelectOption value="observation">Наблюдение</IonSelectOption>
                <IonSelectOption value="care">Уход</IonSelectOption>
                <IonSelectOption value="phenophase">Смена фенофазы</IonSelectOption>
              </IonSelect>
            </IonItem>
          </IonList>

          {kind === 'care' && (
            <IonList inset>
              <IonListHeader><IonLabel>Уход</IonLabel></IonListHeader>
              <IonItem>
                <IonSelect label="Тип ухода *" labelPlacement="stacked" value={careType} onIonChange={(e) => setCareType(e.detail.value)}>
                  {(careTypesQuery.data || []).map(c => <IonSelectOption key={c.id} value={c.id.toString()}>{c.name}</IonSelectOption>)}
                </IonSelect>
              </IonItem>
              <IonItem>
                <IonSelect label="Удобрение" labelPlacement="stacked" value={fertilizer} onIonChange={(e) => setFertilizer(e.detail.value)}>
                  <IonSelectOption value="">Без удобрения</IonSelectOption>
                  {(fertilizersQuery.data || []).map(f => <IonSelectOption key={f.id} value={f.id.toString()}>{f.name}</IonSelectOption>)}
                </IonSelect>
              </IonItem>
              <IonItem>
                <IonLabel>Фото (обязательно)</IonLabel>
                <input type="file" accept="image/*" onChange={(e) => handlePhoto(e.target.files?.[0])} disabled={uploading} />
              </IonItem>
              {uploading && <IonItem><IonNote>Загрузка...</IonNote></IonItem>}
              {photoKey && <IonItem><IonNote color="success">Фото прикреплено</IonNote></IonItem>}
            </IonList>
          )}

          {kind === 'phenophase' && (
            <IonList inset>
              <IonListHeader><IonLabel>Смена фенофазы</IonLabel></IonListHeader>
              <IonItem>
                <IonSelect label="Новая фенофаза *" labelPlacement="stacked" value={phenophase} onIonChange={(e) => setPhenophase(e.detail.value)}>
                  {(phenophasesQuery.data || []).map(p => <IonSelectOption key={p.id} value={p.id.toString()}>{p.name}</IonSelectOption>)}
=======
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
>>>>>>> 42df02362854c6961e09dce1fa9aa9416c13a7e3
                </IonSelect>
              </IonItem>
            </IonList>
          )}
<<<<<<< HEAD

          <IonList inset>
            <IonListHeader><IonLabel>Состояние</IonLabel></IonListHeader>
            <IonItem lines={hasProblem ? 'full' : 'none'}>
              <IonCheckbox checked={hasProblem} onIonChange={(e) => setHasProblem(e.detail.checked)}>Есть проблема</IonCheckbox>
            </IonItem>
            {hasProblem && (
              <IonItem>
                <IonInput label="Описание проблемы *" labelPlacement="stacked" value={problemType} onIonInput={(e) => setProblemType(e.detail.value!)} />
              </IonItem>
            )}
            <IonItem>
              <IonTextarea label="Комментарий" labelPlacement="stacked" value={comment} onIonInput={(e) => setComment(e.detail.value!)} autoGrow />
            </IonItem>
          </IonList>

          <div className="ion-padding">
            <IonButton type="submit" expand="block" disabled={mutation.isPending || uploading}>
              {mutation.isPending ? <IonSpinner name="dots" /> : <><IonIcon icon={cameraOutline} slot="start" /> Сохранить</>}
=======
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
>>>>>>> 42df02362854c6961e09dce1fa9aa9416c13a7e3
            </IonButton>
          </div>
        </form>
      </IonContent>
    </IonPage>
  );
}