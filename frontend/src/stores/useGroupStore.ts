import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { GroupCreatedResponse, JoinGroupResponse } from '@/types';

export interface MyGroup {
  id: string;
  name: string;
  invite_code: string;
  member_count: number;
}

interface GroupState {
  /** Pemilik cache grup (pola resolveOwnAssessment agar cache tidak tampil untuk akun lain). */
  userId: string | null;
  myGroup: MyGroup | null;
  saveGroup: (userId: string | null, group: MyGroup) => void;
  clearGroup: () => void;
}

/**
 * Cache grup aktif pengguna. Sumber kebenaran tetap tabel groups/group_members di Supabase
 * (ditulis FastAPI); store ini menjaga kode undangan & nama grup tetap tampil setelah refresh
 * sehingga papan peringkat bisa langsung dimuat saat membuka halaman Leaderboard.
 */
export const useGroupStore = create<GroupState>()(
  persist(
    (set) => ({
      userId: null,
      myGroup: null,
      saveGroup: (userId, group) => set({ userId, myGroup: group }),
      clearGroup: () => set({ userId: null, myGroup: null }),
    }),
    { name: 'ergopulse_group_store', version: 1 },
  ),
);

export function toMyGroupFromCreated(response: GroupCreatedResponse): MyGroup {
  return {
    id: response.id,
    name: response.name,
    invite_code: response.invite_code,
    member_count: response.member_count,
  };
}

export function toMyGroupFromJoin(response: JoinGroupResponse): MyGroup {
  return {
    id: response.group_id,
    name: response.group_name,
    invite_code: response.invite_code,
    member_count: response.member_count,
  };
}