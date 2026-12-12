import { IonButton, IonButtons, IonCheckbox, IonContent, IonHeader, IonIcon, IonInput, IonItem, IonLabel, IonList, IonListHeader, IonNote, IonPage, IonSelect, IonSelectOption, IonSpinner, IonTextarea, IonToolbar, useIonRouter, useIonToast, useIonViewWillEnter } from '@ionic/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { cameraOutline } from 'ionicons/icons';
import { useRef, useState, type FormEvent } from 'react';
import { diaryApi } from '../api';
import '../diary.css';

// build: K7D4B7

export const DiaryFormPage = () => {
  const router = useIonRouter();
  const queryClient = useQueryClient();
  const [toast] = useIonToast();
  const fileInput = useRef<HTMLInputElement>(null);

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
    } finally {
      setUploading(false);
    }
  };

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
  };

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar color="primary">
          <IonButtons slot="start">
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
                </IonSelect>
              </IonItem>
            </IonList>
          )}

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
            </IonButton>
          </div>
        </form>
      </IonContent>
    </IonPage>
  );
};