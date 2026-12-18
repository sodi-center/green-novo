import { IonContent, IonFab, IonFabButton, IonHeader, IonIcon, IonNote, IonPage, IonSpinner, IonToolbar, useIonRouter, useIonViewWillEnter } from '@ionic/react';
import { addOutline } from 'ionicons/icons';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { diaryApi } from '../api';
import { DiaryEntryCard, DiaryFilters } from '../presentation';
import '../diary.css';

// build: K7D4B7

export const DiaryPage = () => {
  const router = useIonRouter();
  const [plant, setPlant] = useState('');
  const [kind, setKind] = useState('');
  const [onlyProblems, setOnlyProblems] = useState(false);

  const entriesQuery = useQuery({
    queryKey: ['diary', 'entries', plant, kind, onlyProblems],
    queryFn: () => diaryApi.getEntries({
      plant: plant || undefined,
      entry_kind: kind || undefined,
      has_problem: onlyProblems || undefined,
    }),
  });

  const plantsQuery = useQuery({
    queryKey: ['diary', 'plants'],
    queryFn: () => diaryApi.getPlants(),
  });

  useIonViewWillEnter(() => {
    void entriesQuery.refetch();
    void plantsQuery.refetch();
  });

  const entries = entriesQuery.data || [];

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar color="primary">
          <h2 style={{ margin: 0, padding: '0 16px', fontSize: '20px', fontWeight: 600 }}>Дневник наблюдений</h2>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <DiaryFilters
          plants={plantsQuery.data || []}
          plant={plant}
          kind={kind}
          onlyProblems={onlyProblems}
          onChange={(next) => { setPlant(next.plant); setKind(next.kind); setOnlyProblems(next.onlyProblems); }}
        />

        {entriesQuery.isPending && <div className="ion-padding ion-text-center"><IonSpinner name="crescent" /></div>}

        {!entriesQuery.isPending && entries.length === 0 && (
          <div className="ion-padding ion-text-center">
            <IonNote>Записей пока нет. Добавьте первое наблюдение.</IonNote>
          </div>
        )}

        {entries.map((entry) => (
          <DiaryEntryCard
            key={entry.id}
            entry={entry}
            onClick={() => router.push(`/diary/${entry.id}/edit`)}
          />
        ))}

        <IonFab slot="fixed" vertical="bottom" horizontal="end" style={{ marginBottom: '16px', marginRight: '16px' }}>
          <IonFabButton routerLink="/diary/new">
            <IonIcon icon={addOutline} />
          </IonFabButton>
        </IonFab>
      </IonContent>
    </IonPage>
  );
};