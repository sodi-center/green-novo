// frontend/src/features/diary/api.ts
// build: K7D4B7
import { api } from "../../shared/api/client";

export interface DiaryEntry {
  id: number;
  plant: number;
  plant_name: string;
  author_student: number;
  entry_kind: 'observation' | 'care' | 'phenophase';
  event_date: string;
  comment: string;
  has_problem: boolean;
  problem_type: string;
  height_cm: string | null;
  care_type: number | null;
  fertilizer: number | null;
  phenophase: number | null;
  fertilizer_name: string | null;
  phenophase_name: string | null;
  recommendations: { id: number; text: string }[];
  photos: { id: number; file_key: string }[];
}

export interface DiaryReference { id: number; name: string; }
export interface DiaryPlant { id: number; name: string; }

export const diaryApi = {
  getEntries: async (params?: { plant?: string, entry_kind?: string, has_problem?: boolean }): Promise<DiaryEntry[]> => {
    const res = await api.get('/diary/entries/', { params });
    return res.data.results ? res.data.results : res.data;
  },

  getEntry: async (id: number): Promise<DiaryEntry> => {
    const res = await api.get(`/diary/entries/${id}/`);
    return res.data;
  },

  createEntry: async (data: any): Promise<any> => {
    const res = await api.post('/diary/entries/', data);
    return res.data;
  },

  updateEntry: async (id: number, data: any): Promise<any> => {
    const res = await api.patch(`/diary/entries/${id}/`, data);
    return res.data;
  },

  uploadPhoto: async (file: File): Promise<{ file_key: string; preview_key: string }> => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await api.post('/diary/upload-photo/', formData);
    return res.data;
  },

  createRecommendation: async (entryId: number, text: string): Promise<any> => {
    const res = await api.post('/diary/recommendations/', { entry: entryId, text });
    return res.data;
  },

  getPlants: async (): Promise<DiaryPlant[]> => {
    const res = await api.get('/plants/');
    return res.data.results ? res.data.results : res.data;
  },

  getCareTypes: async (): Promise<DiaryReference[]> => {
    const res = await api.get('/diary/care-types/');
    return res.data.results ? res.data.results : res.data;
  },

  getFertilizers: async (): Promise<DiaryReference[]> => {
    const res = await api.get('/diary/fertilizers/');
    return res.data.results ? res.data.results : res.data;
  },

  getPhenophases: async (): Promise<DiaryReference[]> => {
    const res = await api.get('/plants/phenophases/');
    return res.data.results ? res.data.results : res.data;
  },
};