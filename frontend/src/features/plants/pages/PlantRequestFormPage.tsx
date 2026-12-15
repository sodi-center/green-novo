import {
  IonButton, IonContent, IonHeader, IonInput, IonNote, IonPage, IonSpinner,
  IonTextarea, IonTitle, IonToolbar, useIonRouter, useIonViewWillEnter,
} from "@ionic/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";

import type { PlantRequestWrite } from "../../../shared/api/types";
import { useAuthStore } from "../../../shared/stores/auth";
import { createPlantRequest, fetchPlant } from "../api";
import { PlantError } from "../presentation";

type RequestField = "species" | "description";
type FieldErrors = Partial<Record<RequestField, string>>;

function invalidClass(error: string | undefined): string | undefined {
  return error ? "ion-invalid ion-touched" : undefined;
}

function RequestForm({ type, plantId }: { type: PlantRequestWrite["type"]; plantId?: number }) {
  const user = useAuthStore((state) => state.user);
  const router = useIonRouter();
  const queryClient = useQueryClient();
  const [species, setSpecies] = useState("");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState<File>();
  const [errors, setErrors] = useState<string[]>([]);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const fileInput = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);
  const clearFieldError = (field: RequestField) => {
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  };
  const plant = useQuery({
    queryKey: ["plants", user?.id, "request-plant", plantId],
    queryFn: ({ signal }) => fetchPlant(plantId!, false, signal),
    enabled: plantId !== undefined && !!user, networkMode: "always", retry: false,
  });
  useIonViewWillEnter(() => { if (plantId !== undefined && user) void plant.refetch(); }, [plantId, user, plant.refetch]);
  const mutation = useMutation({
    mutationFn: createPlantRequest, networkMode: "always", retry: false,
    onSuccess: () => {
      setSpecies(""); setDescription(""); setFile(undefined); setErrors([]); setFieldErrors({});
      if (fileInput.current) fileInput.current.value = "";
      void queryClient.invalidateQueries({ queryKey: ["plant-requests", user?.id] });
      if (useAuthStore.getState().user?.id === user?.id) router.push("/plants/requests", "forward", "push");
    },
    onSettled: () => { submitting.current = false; },
  });
  const unavailable = plantId !== undefined && (!plant.data || plant.isError || !!plant.data.archived_at);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (submitting.current || mutation.isPending || unavailable) return;
    const problems: string[] = [];
    const nextFieldErrors: FieldErrors = {};
    const addProblem = (field: RequestField, message: string) => {
      problems.push(message);
      nextFieldErrors[field] = message;
    };
    if (type === "new_species" && !species.trim()) addProblem("species", "Укажите предложенный вид.");
    if (!description.trim()) addProblem("description", "Опишите причину заявки.");
    setErrors(problems);
    setFieldErrors(nextFieldErrors);
    mutation.reset();
    if (problems.length) return;
    submitting.current = true;
    mutation.mutate({ type, ...(plantId !== undefined ? { plant: plantId } : {}),
      ...(type === "new_species" ? { proposed_species: species.trim() } : {}),
      problem_description: description.trim(), photo_file: file });
  };
  return <>
    {plantId !== undefined && plant.isPending && <IonSpinner aria-label="Загрузка растения" />}
    {plant.isError && <PlantError error={plant.error} retry={() => void plant.refetch()} />}
    {plant.data && !plant.isError && <p>Растение: {plant.data.name} · №{plant.data.id}</p>}
    <form onSubmit={submit} noValidate className="space-y-3">
      {type === "new_species" && <IonInput label="Предложенный вид *" labelPlacement="stacked" fill="outline"
        className={invalidClass(fieldErrors.species)} errorText={fieldErrors.species}
        maxlength={200} required value={species} disabled={mutation.isPending}
        onIonInput={(event) => { setSpecies(event.detail.value ?? ""); clearFieldError("species"); }} />}
      <IonTextarea label="Описание *" labelPlacement="stacked" fill="outline" autoGrow required
        className={invalidClass(fieldErrors.description)} errorText={fieldErrors.description}
        value={description} disabled={mutation.isPending}
        onIonInput={(event) => { setDescription(event.detail.value ?? ""); clearFieldError("description"); }} />
      <label className="block">Фото растения (необязательно)
        <input className="block w-full" ref={fileInput} type="file" accept="image/*" disabled={mutation.isPending}
          onChange={(event) => setFile(event.target.files?.[0])} />
      </label>
      <IonNote className="block">Прикладывайте только фото растения без людей. Фотография не публикуется в галерее.</IonNote>
      {type === "replacement" && <IonNote className="block">После одобрения растение будет архивировано. Новое растение автоматически не создаётся.</IonNote>}
      {errors.length > 0 && (
        <div role="alert">
          <IonNote color="danger">
            <strong>Проверьте заполнение заявки:</strong>
            <ul>{errors.map((error) => <li key={error}>{error}</li>)}</ul>
          </IonNote>
        </div>
      )}
      {mutation.isError && <PlantError error={mutation.error} />}
      <IonButton type="submit" expand="block" disabled={mutation.isPending || unavailable}>
        {mutation.isPending ? "Отправка…" : "Отправить заявку"}
      </IonButton>
      <IonButton fill="clear" expand="block" routerLink={plantId ? `/plants/${plantId}` : "/plants/new"}
        routerDirection="back" disabled={mutation.isPending}>Отмена</IonButton>
    </form>
  </>;
}

function requestTitle(type: string): string {
  if (type === "correction") return "Исправление вида";
  if (type === "replacement") return "Замена растения";
  if (type === "new_species") return "Запрос нового вида";
  return "Заявка";
}

export function PlantRequestFormPage() {
  const user = useAuthStore((state) => state.user);
  const [params] = useSearchParams();
  const type = params.get("type") ?? "new_species";
  const rawPlant = params.get("plant");
  const plantId = rawPlant === null ? undefined : Number(rawPlant);
  const validPlant = rawPlant === null || (/^\d+$/.test(rawPlant) && Number.isSafeInteger(plantId) && plantId! > 0);
  const valid = validPlant && (type === "new_species"
    || ((type === "correction" || type === "replacement") && plantId !== undefined));
  const allowed = user?.role === "teacher" ? user.profile.schools.length > 0 : user?.role === "student" && user.profile.classes.length > 0;
  return <IonPage>
    <IonHeader><IonToolbar color="primary"><IonTitle>{requestTitle(type)}</IonTitle></IonToolbar></IonHeader>
    <IonContent className="ion-padding"><div className="mx-auto max-w-2xl space-y-3">
      <IonButton fill="clear" routerLink="/plants/requests" routerDirection="back">К заявкам</IonButton>
      {!allowed ? <IonNote>Заявки создают ученики и учителя, закреплённые за школой.</IonNote> :
        !valid ? <div role="alert"><IonNote color="danger">Некорректный тип заявки или номер растения.</IonNote></div> :
          <RequestForm key={`${user?.id}:${type}:${plantId ?? "new"}`} type={type as PlantRequestWrite["type"]} plantId={plantId} />}
    </div></IonContent>
  </IonPage>;
}
