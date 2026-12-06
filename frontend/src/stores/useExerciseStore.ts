import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { ExerciseLogResponse } from '@/types';

interface ExerciseState {
  /** Log terakhir + progres MET mingguan dari POST /api/exercise-logs. */
  lastLog: ExerciseLogResponse | null;
  saveLog: (log: ExerciseLogResponse) => void;
}

/**
 * Cache tampilan tracker MET. Sumber kebenaran tetap tabel exercise_logs di Supabase
 * (ditulis FastAPI); store ini menjaga progres tetap tampil setelah refresh/pindah halaman.
 * Pemilik data dicek lewat lastLog.user_id agar cache tidak tampil untuk akun lain.
 */
export const useExerciseStore = create<ExerciseState>()(
  persist(
    (set) => ({
      lastLog: null,
      saveLog: (log) => set({ lastLog: log }),
    }),
    { name: 'ergopulse_exercise_store', version: 1 },
  ),
);
