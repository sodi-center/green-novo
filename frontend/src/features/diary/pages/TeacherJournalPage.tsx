import { IonButton, IonContent, IonHeader, IonIcon, IonInput, IonPage, IonSpinner, IonToolbar, useIonToast, useIonViewWillEnter } from '@ionic/react';
import { chatbubbleEllipsesOutline } from 'ionicons/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { diaryApi } from '../api';
import { DiaryEntryCard, DiaryFilters } from '../presentation';
import '../diary.css';

// build: K7D4B7

export const TeacherJournalPage = () => {
  const [plant, setPlant] = useState('');
  const [kind, setKind] = useState('');
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const queryClient = useQueryClient();
  const [toast] = useIonToast();

  const entriesQuery = useQuery({
    queryKey: ['diary', 'journal', plant, kind, onlyProblems],
    queryFn: () => diaryApi.getEntries({ plant: plant || undefined, entry_kind: kind || undefined, has_problem: onlyProblems || undefined }),
  });

  const plantsQuery = useQuery({ queryKey: ['diary', 'plants'], queryFn: () => diaryApi.getPlants() });

  useIonViewWillEnter(() => {
    void entriesQuery.refetch();
    void plantsQuery.refetch();
  });

  const mutation = useMutation({
    mutationFn: ({ id, text }: { id: number; text: string }) => diaryApi.createRecommendation(id, text),
    onSuccess: (_, vars) => {
      setDrafts({ ...drafts, [vars.id]: '' });
      void queryClient.invalidateQueries({ queryKey: ['diary'] });
      void toast({ message: 'Рекомендация отправлена', duration: 2000, color: 'success' });
    },
    onError: () => void toast({ message: 'Ошибка отправки', duration: 2000, color: 'danger' }),
  });

  const entries = entriesQuery.data || [];

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar color="primary">
          <h2 style={{ margin: 0, padding: '0 16px', fontSize: '20px', fontWeight: 600 }}>Журнал группы</h2>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <DiaryFilters
          plants={plantsQuery.data || []} plant={plant} kind={kind} onlyProblems={onlyProblems}
          onChange={(next) => { setPlant(next.plant); setKind(next.kind); setOnlyProblems(next.onlyProblems); }}
        />

        {entriesQuery.isPending && <div className="ion-padding ion-text-center"><IonSpinner name="crescent" /></div>}
        
        {!entriesQuery.isPending && entries.length === 0 && (
          <div className="ion-padding ion-text-center">По вашему запросу записей нет.</div>
        )}

        {entries.map((entry) => (
          <DiaryEntryCard key={entry.id} entry={entry} footer={
            <div style={{ marginTop: '12px', paddingTop: '12px', borderTop: '1px solid var(--ion-color-step-150)' }}>
              <IonInput
                fill="outline" placeholder="Написать рекомендацию..." value={drafts[entry.id] || ''}
                onIonInput={(e) => setDrafts({ ...drafts, [entry.id]: e.detail.value! })}
                disabled={mutation.isPending}
              />
              <IonButton 
                expand="block" 
                style={{ marginTop: '8px' }}
                disabled={mutation.isPending || !(drafts[entry.id] || '').trim()}
                onClick={() => mutation.mutate({ id: entry.id, text: drafts[entry.id] })}
              >
                <IonIcon icon={chatbubbleEllipsesOutline} slot="start" /> Отправить
              </IonButton>
            </div>
          } />
        ))}
      </IonContent>
    </IonPage>
  );
};
