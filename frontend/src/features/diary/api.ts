import { isAxiosError } from "axios";
import { api } from "../../shared/api/client";
import type { Paginated } from "../../shared/api/types";
// build: K7D4B7
<<<<<<< HEAD
import axios from 'axios';

const axiosInstance = axios.create({
  baseURL: '/api/v1/diary',
});

axiosInstance.interceptors.request.use((config) => {
  const token = localStorage.getItem('gn_access');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export interface DiaryEntry {
  id: number;
  plant: number;
  plant_name: string;
  entry_kind: 'observation' | 'care' | 'phenophase';
  event_date: string;
  comment: string;
  has_problem: boolean;
  problem_type: string;
  height_cm: string | null;
  fertilizer_name: string | null;
  recommendations: { id: number; text: string }[];
  photos: { id: number; file_key: string }[];
}

export interface DiaryReference { id: number; name: string; }
export interface DiaryPlant { id: number; name: string; }

export const diaryApi = {
  getEntries: async (params?: { plant?: string; entry_kind?: string; has_problem?: boolean }): Promise<DiaryEntry[]> => {
    const res = await axiosInstance.get('/entries/', { params });
    return res.data.results ? res.data.results : res.data;
  },

  createEntry: async (data: any): Promise<any> => {
    const res = await axiosInstance.post('/entries/', data);
    return res.data;
  },

  uploadPhoto: async (file: File): Promise<{ file_key: string; preview_key: string }> => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await axiosInstance.post('/upload-photo/', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },

  createRecommendation: async (entryId: number, text: string): Promise<any> => {
    const res = await axiosInstance.post('/recommendations/', { entry: entryId, text });
    return res.data;
  },

  getPlants: async (): Promise<DiaryPlant[]> => {
    const res = await axios.get('/api/v1/plants/');
    return res.data.results ? res.data.results : res.data;
  },

  getCareTypes: async (): Promise<DiaryReference[]> => {
    const res = await axiosInstance.get('/care-types/');
    return res.data.results ? res.data.results : res.data;
  },

  getFertilizers: async (): Promise<DiaryReference[]> => {
    const res = await axiosInstance.get('/fertilizers/');
    return res.data.results ? res.data.results : res.data;
  },

  getPhenophases: async (): Promise<DiaryReference[]> => {
    const res = await axiosInstance.get('/phenophases/');
    return res.data.results ? res.data.results : res.data;
  },
};
=======
/** Тип записи дневника (совпадает с `DiaryEntry.ENTRY_KINDS` на бэкенде). */
export type DiaryEntryKind = "observation" | "care" | "phenophase";
/** Фото записи: ключ в хранилище приходит готовым URL (`/media/...`). */
export interface DiaryPhoto {
  id: number;
  file_key: string;
  preview_key: string;
  sort_order: number;
  deleted_at: string | null;
  deletion_reason: string;
}
/** Рекомендация учителя к записи (SC-5). */
export interface DiaryRecommendation {
  id: number;
  teacher: number;
  teacher_name: string;
  entry: number;
  plant: number;
  text: string;
  created_at: string;
}
/** Запись дневника в ленте и журнале группы. */
export interface DiaryEntry {
  id: number;
  plant: number;
  plant_name: string;
  entry_kind: DiaryEntryKind;
  event_date: string;
  comment: string;
  has_problem: boolean;
  problem_type: string;
  height_cm: string | null;
  fertilizer_name: string | null;
  recommendations: DiaryRecommendation[];
  photos: DiaryPhoto[];
}
/** Элемент справочника (типы ухода, удобрения, фенофазы). */
export interface DiaryReference {
  id: number;
  name: string;
}
/** Растение в выпадающих списках дневника (контракт `plants.Plant`). */
export interface DiaryPlant {
  id: number;
  name: string;
  place_description: string;
}
export interface DiaryFilters {
  plant?: number;
  entry_kind?: DiaryEntryKind;
  has_problem?: boolean;
}
/** Запись на создание: условные поля заполняются по `entry_kind`. */
export interface DiaryEntryWrite {
  plant: number;
  entry_kind: DiaryEntryKind;
  event_date: string;
  comment: string;
  has_problem: boolean;
  problem_type: string;
  height_cm?: string | null;
  care_type?: number;
  fertilizer?: number;
  phenophase?: number;
  photos?: { file_key: string; preview_key: string }[];
}
async function fetchAll<T>(path: string, params: Record<string, string | number | boolean> = {}, signal?: AbortSignal): Promise<T[]> {
  const results: T[] = [];
  let page = 1;
  for (;;) {
    const { data } = await api.get<Paginated<T>>(path, { params: { ...params, page }, signal });
    results.push(...data.results);
    if (!data.next) return results;
    page += 1;
  }
}
export function fetchDiaryEntries(filters: DiaryFilters, signal?: AbortSignal): Promise<DiaryEntry[]> {
  const params: Record<string, string | number | boolean> = {};
  if (filters.plant !== undefined) params.plant = filters.plant;
  if (filters.entry_kind) params.entry_kind = filters.entry_kind;
  if (filters.has_problem) params.has_problem = "true";
  return fetchAll<DiaryEntry>("/diary/entries/", params, signal);
}
export function fetchDiaryPlants(signal?: AbortSignal): Promise<DiaryPlant[]> {
  return fetchAll<DiaryPlant>("/plants/", {}, signal);
}
export async function fetchDiaryReferences(signal?: AbortSignal) {
  const [careTypes, fertilizers, phenophases] = await Promise.all([
    fetchAll<DiaryReference>("/diary/care-types/", {}, signal),
    fetchAll<DiaryReference>("/diary/fertilizers/", {}, signal),
    fetchAll<DiaryReference>("/diary/phenophases/", {}, signal),
  ]);
  return { careTypes, fertilizers, phenophases };
}
export async function createDiaryEntry(payload: DiaryEntryWrite): Promise<DiaryEntry> {
  const { data } = await api.post<DiaryEntry>("/diary/entries/", payload);
  return data;
}
export async function uploadDiaryPhoto(file: File): Promise<{ file_key: string; preview_key: string }> {
  const body = new FormData();
  body.append("file", file);
  const { data } = await api.post<{ file_key: string; preview_key: string }>("/diary/upload-photo/", body);
  return data;
}
export async function createDiaryRecommendation(entryId: number, text: string): Promise<DiaryRecommendation> {
  const { data } = await api.post<DiaryRecommendation>("/diary/recommendations/", { entry: entryId, text });
  return data;
}
const fieldLabels: Record<string, string> = {
  plant: "Растение", entry_kind: "Тип записи", event_date: "Дата события", comment: "Комментарий",
  care_type: "Тип ухода", fertilizer: "Удобрение", phenophase: "Фенофаза", photos: "Фотографии",
  has_problem: "Проблема", problem_type: "Описание проблемы", height_cm: "Высота",
  entry: "Запись", text: "Текст", file: "Файл", detail: "", non_field_errors: "",
};
function errorText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(errorText).join(" ");
  if (value && typeof value === "object") {
    return Object.entries(value).map(([key, detail]) => {
      const label = fieldLabels[key] ?? key;
      return `${label ? `${label}: ` : ""}${errorText(detail)}`;
    }).join(" ");
  }
  return "";
}
/** Человеческий текст ошибки дневника (правила брендбука: без технического шума). */
export function diaryError(error: unknown): string {
  if (isAxiosError(error)) {
    const data: unknown = error.response?.data;
    if (data && typeof data === "object") {
      const message = errorText(data);
      if (message) return message;
    }
    return error.response ? "Сервер недоступен. Попробуйте ещё раз." : "Нет связи с сервером. Проверьте подключение.";
  }
  return error instanceof Error ? error.message : "Не удалось выполнить действие. Попробуйте ещё раз.";
}
>>>>>>> 42df02362854c6961e09dce1fa9aa9416c13a7e3
