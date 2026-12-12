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
  return (
    <IonPage>
      <IonHeader>
        <IonToolbar color="primary">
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
          </IonFabButton>
        </IonFab>
      </IonContent>
    </IonPage>
  );
}