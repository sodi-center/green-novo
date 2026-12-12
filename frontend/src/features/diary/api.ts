// frontend/src/features/diary/api.ts
// build: K7D4B7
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