import { z } from 'zod';

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Email wajib diisi.')
    .email('Format email tidak valid.'),
  password: z
    .string()
    .min(6, 'Kata sandi minimal 6 karakter.'),
});

export type LoginFormValues = z.infer<typeof loginSchema>;

export const registerSchema = z
  .object({
    full_name: z
      .string()
      .trim()
      .min(2, 'Nama lengkap minimal 2 karakter.')
      .max(80, 'Nama lengkap maksimal 80 karakter.'),
    role: z.enum(['mahasiswa', 'pekerja'], {
      required_error: 'Pilih peran Anda.',
    }),
    gender: z.enum(['L', 'P']).optional().nullable(),
    email: z
      .string()
      .trim()
      .min(1, 'Email wajib diisi.')
      .email('Format email tidak valid.'),
    password: z
      .string()
      .min(6, 'Kata sandi minimal 6 karakter.')
      .max(72, 'Kata sandi maksimal 72 karakter.'),
    confirmPassword: z.string().min(1, 'Konfirmasi kata sandi wajib diisi.'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Konfirmasi kata sandi tidak cocok.',
    path: ['confirmPassword'],
  });

export type RegisterFormValues = z.infer<typeof registerSchema>;

export function mapSupabaseAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'Email atau kata sandi salah.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Email belum dikonfirmasi. Silakan cek kotak masuk email Anda.';
  }
  if (lower.includes('user already registered')) {
    return 'Email sudah terdaftar. Silakan masuk melalui halaman Login.';
  }
  if (lower.includes('password should be at least')) {
    return 'Kata sandi harus terdiri dari minimal 6 karakter.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Terlalu banyak percobaan. Tunggu beberapa saat sebelum mencoba lagi.';
  }
  if (lower.includes('network') || lower.includes('fetch')) {
    return 'Koneksi ke layanan Supabase Auth gagal. Periksa internet atau konfigurasi .env Anda.';
  }
  return message;
}
