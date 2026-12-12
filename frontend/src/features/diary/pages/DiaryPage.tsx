<<<<<<< HEAD
import { IonContent, IonFab, IonFabButton, IonHeader, IonIcon, IonNote, IonPage, IonSpinner, IonToolbar, useIonViewWillEnter } from '@ionic/react';
import { addOutline } from 'ionicons/icons';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { diaryApi } from '../api';
import { DiaryEntryCard, DiaryFilters } from '../presentation';
import '../diary.css';

// build: K7D4B7

export const DiaryPage = () => {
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

=======
import {
  IonContent, IonFab, IonFabButton, IonHeader, IonIcon, IonNote, IonPage,
  IonSpinner, IonToolbar, useIonViewWillEnter,
} from "@ionic/react";
import { useQuery } from "@tanstack/react-query";
import { addOutline } from "ionicons/icons";
import { useState } from "react";
import { SectionTitle } from "../../../shared/components/SectionTitle";
import { useAuthStore } from "../../../shared/stores/auth";
import { fetchDiaryEntries, fetchDiaryPlants, type DiaryEntryKind } from "../api";
import "../diary.css";
import { DiaryCount, DiaryEntryCard, DiaryError, DiaryFilters } from "../presentation";
/**
 * Лента наблюдений школьника (SC-2, SC-3): свои записи, фильтры по растению
 * и типу записи, создание записи — плавающей кнопкой.
 */
// build: K7D4B7
export function DiaryPage() {
  const user = useAuthStore((state) => state.user);
  const [plant, setPlant] = useState<number | null>(null);
  const [kind, setKind] = useState<DiaryEntryKind | null>(null);
  const [onlyProblems, setOnlyProblems] = useState(false);
  const entries = useQuery({
    networkMode: "always",
    queryKey: ["diary", user?.id, "entries", plant, kind, onlyProblems],
    queryFn: ({ signal }) => fetchDiaryEntries({
      ...(plant !== null ? { plant } : {}),
      ...(kind !== null ? { entry_kind: kind } : {}),
      ...(onlyProblems ? { has_problem: true } : {}),
    }, signal),
    enabled: !!user,
  });
  const plants = useQuery({
    networkMode: "always",
    queryKey: ["diary", user?.id, "plants"],
    queryFn: ({ signal }) => fetchDiaryPlants(signal),
    enabled: !!user,
  });
  useIonViewWillEnter(() => {
    if (!user) return;
    void entries.refetch();
    void plants.refetch();
  }, [user, entries.refetch, plants.refetch]);
  const list = entries.data ?? [];
>>>>>>> 42df02362854c6961e09dce1fa9aa9416c13a7e3
  return (
    <IonPage>
      <IonHeader>
        <IonToolbar color="primary">
<<<<<<< HEAD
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
          <DiaryEntryCard key={entry.id} entry={entry} />
        ))}

        <IonFab slot="fixed" vertical="bottom" horizontal="end" style={{ marginBottom: '16px', marginRight: '16px' }}>
          <IonFabButton routerLink="/diary/new">
            <IonIcon icon={addOutline} />
=======
          <SectionTitle title="Дневник наблюдений" />
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <DiaryFilters plants={plants.data ?? []} plant={plant} kind={kind} onlyProblems={onlyProblems}
          onChange={(next) => { setPlant(next.plant); setKind(next.kind); setOnlyProblems(next.onlyProblems); }} />
        {plants.isError && <DiaryError error={plants.error} retry={() => void plants.refetch()} />}
        {entries.isPending && (
          <div className="ion-padding" role="status"><IonSpinner name="crescent" aria-label="Загрузка записей" /></div>
        )}
        {entries.isError && <DiaryError error={entries.error} retry={() => void entries.refetch()} />}
        {!entries.isError && entries.data && (
          <>
            <DiaryCount count={list.length} />
            {list.map((entry) => <DiaryEntryCard key={entry.id} entry={entry} />)}
            {list.length === 0 && (
              <div className="ion-padding ion-text-center">
                <IonNote>Записей пока нет. Добавьте первое наблюдение.</IonNote>
              </div>
            )}
          </>
        )}
        <IonFab slot="fixed" vertical="bottom" horizontal="end">
          <IonFabButton routerLink="/diary/new" aria-label="Добавить запись" title="Добавить запись">
            <IonIcon aria-hidden="true" icon={addOutline} />
>>>>>>> 42df02362854c6961e09dce1fa9aa9416c13a7e3
          </IonFabButton>
        </IonFab>
      </IonContent>
    </IonPage>
  );
}