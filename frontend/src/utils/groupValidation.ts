/**
 * Logika murni Fitur 7 — Peer-Support & Streak Leaderboard.
 * Validasi mengikuti backend app/schemas/group.py & app/services/group_service.py
 * serta docs/schema.md (groups.invite_code varchar(6) ~ '^[A-Z0-9]{6}$').
 */
import { z } from 'zod';
import type { LeaderboardEntry, LeaderboardResponse } from '@/types';

/** Mirror CHECK docs/schema.md: invite_code varchar(6) ~ '^[A-Z0-9]{6}$'. */
export const INVITE_CODE_PATTERN = /^[A-Z0-9]{6}$/;

export function isValidInviteCode(code: string): boolean {
  return INVITE_CODE_PATTERN.test(code);
}

/** Mirror field_validator backend: kode di-trim lalu di-uppercase. */
export function normalizeInviteCode(code: string): string {
  return code.trim().toUpperCase();
}

/** Mirror GroupCreateRequest backend: nama 2-80 karakter, di-trim. */
export const groupCreateSchema = z.object({
  name: z
    .string({
      required_error: 'Nama grup wajib diisi.',
      invalid_type_error: 'Nama grup wajib diisi.',
    })
    .trim()
    .min(2, 'Nama grup minimal 2 karakter.')
    .max(80, 'Nama grup maksimal 80 karakter.'),
});

export type GroupCreateFormValues = z.infer<typeof groupCreateSchema>;

/**
 * Mirror JoinGroupRequest backend. Normalisasi huruf kapital dilakukan di handler
 * (onChange input & submit) agar skema tetap objek polos seperti form lainnya.
 */
export const joinGroupSchema = z.object({
  invite_code: z
    .string({
      required_error: 'Kode grup wajib diisi.',
      invalid_type_error: 'Kode grup wajib diisi.',
    })
    .min(1, 'Kode grup wajib diisi.')
    .refine((value) => isValidInviteCode(normalizeInviteCode(value)), {
      message: 'Kode grup harus 6 karakter kombinasi huruf kapital dan angka.',
    }),
});

export type JoinGroupFormValues = z.infer<typeof joinGroupSchema>;

/** Alphabet sama dengan backend generate_invite_code: tanpa 0/O dan 1/I agar mudah dibaca. */
const INVITE_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Kode untuk fallback Mode Demo Lokal (backend memakai secrets; FE crypto.getRandomValues). */
export function generateInviteCode(): string {
  const bytes = new Uint32Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(
    bytes,
    (byte) => INVITE_CODE_ALPHABET[byte % INVITE_CODE_ALPHABET.length],
  ).join('');
}

/** Salin kode undangan 1 klik; fallback textarea bila Clipboard API diblokir browser. */
export async function copyInviteCode(code: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(code);
    return true;
  } catch {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = code;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return copied;
    } catch {
      return false;
    }
  }
}

export interface LocalLeaderboardInput {
  groupId: string;
  groupName: string;
  inviteCode: string;
  userId: string;
  fullName: string;
  dailyStreak: number;
  weeklyMet: number;
  weeklyStretchMin: number;
  generatedAt?: Date;
}

/**
 * Fallback Mode Demo Lokal (tanpa backend): leaderboard hanya memuat pengguna lokal
 * dengan MET/streak dari cache browser. Data peer sungguhan tetap membutuhkan FastAPI.
 */
export function buildLocalLeaderboard(input: LocalLeaderboardInput): LeaderboardResponse {
  const generatedAt = (input.generatedAt ?? new Date()).toISOString();
  const entry: LeaderboardEntry = {
    rank: 1,
    user_id: input.userId,
    full_name: input.fullName,
    daily_streak: Math.max(0, Math.round(input.dailyStreak)),
    weekly_met: Number(Math.max(0, input.weeklyMet).toFixed(2)),
    weekly_stretch_min: Number(Math.max(0, input.weeklyStretchMin).toFixed(2)),
  };
  return {
    group: {
      id: input.groupId,
      name: input.groupName,
      invite_code: input.inviteCode,
      created_at: generatedAt,
    },
    total_members: 1,
    generated_at: generatedAt,
    entries: [entry],
  };
}