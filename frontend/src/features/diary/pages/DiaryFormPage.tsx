import { IonButton, IonButtons, IonCheckbox, IonContent, IonHeader, IonIcon, IonInput, IonItem, IonLabel, IonList, IonListHeader, IonNote, IonPage, IonSelect, IonSelectOption, IonSpinner, IonTextarea, IonToolbar, useIonRouter, useIonToast, useIonViewWillEnter } from '@ionic/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { cameraOutline } from 'ionicons/icons';
import { useEffect, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { diaryApi } from '../api';
import { useAuthStore } from '../../../shared/stores/auth';
import '../diary.css';

// build: K7D4B7

const today = () => new Date().toISOString().split('T')[0];

export const DiaryFormPage = () => {
  const router = useIonRouter();
  const queryClient = useQueryClient();
  const [toast] = useIonToast();
  const user = useAuthStore((state) => state.user);

  const { id } = useParams<{ id?: string }>();
  const entryId = id ? Number(id) : null;
  const isEdit = entryId !== null;

  const [plant, setPlant] = useState<string>('');
  const [kind, setKind] = useState<string>('observation');
  const [eventDate, setEventDate] = useState<string>(today());
  const [comment, setComment] = useState('');
  const [careType, setCareType] = useState<string>('');
  const [fertilizer, setFertilizer] = useState<string>('');
  const [phenophase, setPhenophase] = useState<string>('');
  const [hasProblem, setHasProblem] = useState(false);
  const [problemType, setProblemType] = useState('');
  const [photoKey, setPhotoKey] = useState<string | null>(null);
  const [photoChanged, setPhotoChanged] = useState(false);
  const [uploading, setUploading] = useState(false);

  const plantsQuery = useQuery({ queryKey: ['diary', 'plants'], queryFn: () => diaryApi.getPlants() });
  const careTypesQuery = useQuery({ queryKey: ['diary', 'careTypes'], queryFn: () => diaryApi.getCareTypes() });
  const fertilizersQuery = useQuery({ queryKey: ['diary', 'fertilizers'], queryFn: () => diaryApi.getFertilizers() });
  const phenophasesQuery = useQuery({ queryKey: ['diary', 'phenophases'], queryFn: () => diaryApi.getPhenophases() });

  const entryQuery = useQuery({
    queryKey: ['diary', 'entry', entryId],
    queryFn: () => diaryApi.getEntry(entryId!),
    enabled: isEdit,
  });

  // Сброс при каждом входе в режим создания
  useIonViewWillEnter(() => {
    if (isEdit) {
      void entryQuery.refetch();
      return;
    }
    setPlant('');
    setKind('observation');
    setEventDate(today());
    setComment('');
    setCareType('');
    setFertilizer('');
    setPhenophase('');
    setHasProblem(false);
    setProblemType('');
    setPhotoKey(null);
    setPhotoChanged(false);
    setUploading(false);
  });

  // Дефолты справочников для создания (только если поле пустое)
  useEffect(() => {
    if (isEdit) return;
    if (!plant && plantsQuery.data?.length) setPlant(String(plantsQuery.data[0].id));
    if (!careType && careTypesQuery.data?.length) setCareType(String(careTypesQuery.data[0].id));
    if (!fertilizer && fertilizersQuery.data?.length) setFertilizer(String(fertilizersQuery.data[0].id));
    if (!phenophase && phenophasesQuery.data?.length) setPhenophase(String(phenophasesQuery.data[0].id));
  }, [isEdit, plant, careType, fertilizer, phenophase, plantsQuery.data, careTypesQuery.data, fertilizersQuery.data, phenophasesQuery.data]);

  // Префил при редактировании
  useEffect(() => {
    if (!isEdit || !entryQuery.data) return;
    const e = entryQuery.data;
    setPlant(String(e.plant));
    setKind(e.entry_kind);
    setEventDate(e.event_date);
    setComment(e.comment || '');
    setHasProblem(e.has_problem);
    setProblemType(e.problem_type || '');
    setPhotoKey(e.photos?.[0]?.file_key ?? null);
    setCareType(e.care_type ? String(e.care_type) : '');
    setFertilizer(e.fertilizer ? String(e.fertilizer) : '');
    setPhenophase(e.phenophase ? String(e.phenophase) : '');
  }, [isEdit, entryQuery.data]);

  // Может ли текущий пользователь редактировать
  const canEdit = !isEdit
    || user?.role === 'admin'
    || (entryQuery.data && user && String(entryQuery.data.author_student) === String(user.id));

  const handlePhoto = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const res = await diaryApi.uploadPhoto(file);
      setPhotoKey(res.file_key);
      setPhotoChanged(true);
      void toast({ message: 'Фото загружено', duration: 1500, color: 'success' });
    } catch {
      void toast({ message: 'Ошибка загрузки фото', duration: 2000, color: 'danger' });
    } finally {
      setUploading(false);
    }
  };

  const mutation = useMutation({
    mutationFn: (payload: any) => isEdit ? diaryApi.updateEntry(entryId!, payload) : diaryApi.createEntry(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['diary'] });
      void toast({
        message: isEdit ? 'Запись обновлена' : 'Запись сохранена',
        duration: 2000,
        color: 'success',
      });
      router.push('/diary', 'back', 'pop');
    },
    onError: () => void toast({ message: 'Ошибка при сохранении', duration: 2000, color: 'danger' }),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    if (!plant) return void toast({ message: 'Выберите растение', duration: 1500, color: 'warning' });

    const payload: any = {
      plant: Number(plant),
      entry_kind: kind,
      event_date: eventDate,
      comment,
      has_problem: hasProblem,
      problem_type: hasProblem ? problemType : '',
      care_type: kind === 'care' && careType ? Number(careType) : null,
      fertilizer: kind === 'care' && fertilizer ? Number(fertilizer) : null,
      phenophase: kind === 'phenophase' && phenophase ? Number(phenophase) : null,
    };

    // photos шлём только если пользователь загрузил новое фото (в edit) или это создание
    if (photoKey && (!isEdit || photoChanged)) {
      payload.photos = [{ file_key: photoKey, preview_key: photoKey }];
    }

    mutation.mutate(payload);
  };

  if (isEdit && entryQuery.isPending) {
    return (
      <IonPage>
        <IonHeader>
          <IonToolbar color="primary">
            <IonButtons slot="start">
              <IonButton onClick={() => router.push('/diary', 'back', 'pop')}>Назад</IonButton>
            </IonButtons>
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 600 }}>Загрузка...</h2>
          </IonToolbar>
        </IonHeader>
        <IonContent>
          <div className="ion-padding ion-text-center"><IonSpinner name="crescent" /></div>
        </IonContent>
      </IonPage>
    );
  }

  const title = isEdit
    ? (canEdit ? 'Редактирование записи' : 'Просмотр записи')
    : 'Новая запись';

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar color="primary">
          <IonButtons slot="start">
            <IonButton onClick={() => router.push('/diary', 'back', 'pop')}>Назад</IonButton>
          </IonButtons>
          <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 600 }}>{title}</h2>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <form onSubmit={handleSubmit}>
          <IonList inset>
            <IonListHeader><IonLabel>Что наблюдаем</IonLabel></IonListHeader>
            <IonItem>
              <IonSelect label="Растение *" labelPlacement="stacked" value={plant}
                disabled={isEdit || !canEdit}
                onIonChange={(e) => setPlant(e.detail.value)}>
                {(plantsQuery.data || []).map(p => <IonSelectOption key={p.id} value={p.id.toString()}>{p.name}</IonSelectOption>)}
              </IonSelect>
            </IonItem>
            <IonItem>
              <IonInput label="Дата *" labelPlacement="stacked" type="date" value={eventDate}
                disabled={!canEdit}
                onIonInput={(e) => setEventDate(e.detail.value!)} />
            </IonItem>
            <IonItem>
              <IonSelect label="Тип записи *" labelPlacement="stacked" value={kind}
                disabled={!canEdit}
                onIonChange={(e) => setKind(e.detail.value)}>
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
                <IonSelect label="Тип ухода *" labelPlacement="stacked" value={careType}
                  disabled={!canEdit}
                  onIonChange={(e) => setCareType(e.detail.value)}>
                  {(careTypesQuery.data || []).map(c => <IonSelectOption key={c.id} value={c.id.toString()}>{c.name}</IonSelectOption>)}
                </IonSelect>
              </IonItem>
              <IonItem>
                <IonSelect label="Удобрение" labelPlacement="stacked" value={fertilizer}
                  disabled={!canEdit}
                  onIonChange={(e) => setFertilizer(e.detail.value)}>
                  <IonSelectOption value="">Без удобрения</IonSelectOption>
                  {(fertilizersQuery.data || []).map(f => <IonSelectOption key={f.id} value={f.id.toString()}>{f.name}</IonSelectOption>)}
                </IonSelect>
              </IonItem>
              <IonItem>
                <IonLabel>Фото (обязательно)</IonLabel>
                <input type="file" accept="image/*"
                  disabled={uploading || !canEdit}
                  onChange={(e) => handlePhoto(e.target.files?.[0])} />
              </IonItem>
              {uploading && <IonItem><IonNote>Загрузка...</IonNote></IonItem>}
              {photoKey && !uploading && <IonItem><IonNote color="success">Фото прикреплено</IonNote></IonItem>}
            </IonList>
          )}

          {kind === 'phenophase' && (
            <IonList inset>
              <IonListHeader><IonLabel>Смена фенофазы</IonLabel></IonListHeader>
              <IonItem>
                <IonSelect label="Новая фенофаза *" labelPlacement="stacked" value={phenophase}
                  disabled={!canEdit}
                  onIonChange={(e) => setPhenophase(e.detail.value)}>
                  {(phenophasesQuery.data || []).map(p => <IonSelectOption key={p.id} value={p.id.toString()}>{p.name}</IonSelectOption>)}
                </IonSelect>
              </IonItem>
            </IonList>
          )}

          <IonList inset>
            <IonListHeader><IonLabel>Состояние</IonLabel></IonListHeader>
            <IonItem lines={hasProblem ? 'full' : 'none'}>
              <IonCheckbox checked={hasProblem} disabled={!canEdit}
                onIonChange={(e) => setHasProblem(e.detail.checked)}>Есть проблема</IonCheckbox>
            </IonItem>
            {hasProblem && (
              <IonItem>
                <IonInput label="Описание проблемы *" labelPlacement="stacked" value={problemType}
                  disabled={!canEdit}
                  onIonInput={(e) => setProblemType(e.detail.value!)} />
              </IonItem>
            )}
            <IonItem>
              <IonTextarea label="Комментарий" labelPlacement="stacked" value={comment}
                disabled={!canEdit}
                onIonInput={(e) => setComment(e.detail.value!)} autoGrow />
            </IonItem>
          </IonList>

          {canEdit && (
            <div className="ion-padding">
              <IonButton type="submit" expand="block" disabled={mutation.isPending || uploading}>
                {mutation.isPending
                  ? <IonSpinner name="dots" />
                  : <><IonIcon icon={cameraOutline} slot="start" /> {isEdit ? 'Сохранить изменения' : 'Сохранить'}</>}
              </IonButton>
            </div>
          )}

          {!canEdit && (
            <div className="ion-padding ion-text-center">
              <IonNote>Просмотр записи. Редактирование недоступно.</IonNote>
            </div>
          )}
        </form>
      </IonContent>
    </IonPage>
  );
};
