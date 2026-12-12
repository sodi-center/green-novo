import {
  IonButton, IonContent, IonHeader, IonIcon, IonInput, IonNote, IonPage,
  IonSpinner, IonToolbar, useIonToast, useIonViewWillEnter,
} from "@ionic/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { chatbubbleEllipsesOutline } from "ionicons/icons";
import { useState, type FormEvent } from "react";
import { SectionTitle } from "../../../shared/components/SectionTitle";
import { useAuthStore } from "../../../shared/stores/auth";
import {
  createDiaryRecommendation, fetchDiaryEntries, fetchDiaryPlants,
  type DiaryEntry, type DiaryEntryKind,
} from "../api";
import "../diary.css";
import { DiaryCount, DiaryEntryCard, DiaryError, DiaryFilters } from "../presentation";
// build: K7D4B7
/**
 * Журнал группы (SC-6, SC-5): учитель видит записи классов/школ и оставляет
 * рекомендации к конкретной записи. Фильтры — растение, тип, только проблемы.
 */
export function TeacherJournalPage() {
  const user = useAuthStore((state) => state.user);
  const queryClient = useQueryClient();
  const [toast] = useIonToast();
  const [plant, setPlant] = useState<number | null>(null);
  const [kind, setKind] = useState<DiaryEntryKind | null>(null);
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const entries = useQuery({
    networkMode: "always",
    queryKey: ["diary", user?.id, "journal", plant, kind, onlyProblems],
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
  const mutation = useMutation({
    networkMode: "always",
    mutationFn: ({ entryId, text }: { entryId: number; text: string }) => createDiaryRecommendation(entryId, text),
    onSuccess: async (_data, variables) => {
      setDrafts((current) => ({ ...current, [variables.entryId]: "" }));
      await queryClient.invalidateQueries({ queryKey: ["diary", user?.id] });
      void toast({ message: "Рекомендация отправлена", duration: 2000, color: "success" });
    },
  });
  const submit = (event: FormEvent, entry: DiaryEntry) => {
    event.preventDefault();
    const text = (drafts[entry.id] ?? "").trim();
    if (!text || mutation.isPending) return;
    mutation.mutate({ entryId: entry.id, text });
  };
  const list = entries.data ?? [];
  return (
    <IonPage>
      <IonHeader>
        <IonToolbar color="primary">
          <SectionTitle title="Журнал группы" />
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <DiaryFilters plants={plants.data ?? []} plant={plant} kind={kind} onlyProblems={onlyProblems}
          onChange={(next) => { setPlant(next.plant); setKind(next.kind); setOnlyProblems(next.onlyProblems); }} />
        {plants.isError && <DiaryError error={plants.error} retry={() => void plants.refetch()} />}
        {entries.isPending && (
          <div className="ion-padding" role="status"><IonSpinner name="crescent" aria-label="Загрузка журнала" /></div>
        )}
        {entries.isError && <DiaryError error={entries.error} retry={() => void entries.refetch()} />}
        {mutation.isError && <DiaryError error={mutation.error} />}
        {!entries.isError && entries.data && (
          <>
            <DiaryCount count={list.length} />
            {list.map((entry) => (
              <DiaryEntryCard key={entry.id} entry={entry} footer={
                <form onSubmit={(event) => submit(event, entry)} className="diary-reply">
                  <IonInput fill="outline" label="Рекомендация ученику" labelPlacement="stacked"
                    placeholder="Например: при пожелтении листьев полей чаще"
                    value={drafts[entry.id] ?? ""} maxlength={1000}
                    disabled={mutation.isPending}
                    onIonInput={(event) => {
                      const value = event.detail.value ?? "";
                      setDrafts((current) => ({ ...current, [entry.id]: value }));
                    }} />
                  <IonButton type="submit" expand="block" disabled={mutation.isPending || !(drafts[entry.id] ?? "").trim()}>
                    <IonIcon aria-hidden="true" icon={chatbubbleEllipsesOutline} slot="start" />
                    Отправить
                  </IonButton>
                </form>
              } />
            ))}
            {list.length === 0 && (
              <div className="ion-padding ion-text-center">
                <IonNote>По вашему запросу записей не найдено.</IonNote>
              </div>
            )}
          </>
        )}
      </IonContent>
    </IonPage>
  );
}