import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { LbpAssessment } from '@/types';

interface LbpState {
  latestAssessment: LbpAssessment | null;
  saveAssessment: (assessment: LbpAssessment) => void;
}

/**
 * Cache tampilan hasil skrining LBP. Sumber kebenaran tetap tabel lbp_assessments di Supabase
 * (ditulis FastAPI), store ini hanya menjaga hasil terakhir tetap tampil setelah refresh.
 */
export const useLbpStore = create<LbpState>()(
  persist(
    (set) => ({
      latestAssessment: null,
      saveAssessment: (assessment) => set({ latestAssessment: assessment }),
    }),
    { name: 'ergopulse_lbp_store', version: 1 },
  ),
);
