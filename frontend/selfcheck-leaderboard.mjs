/**
 * Self-check logika murni Fitur 7 (validasi nama/kode grup, generator kode undangan,
 * dan fallback leaderboard Mode Demo Lokal).
 * Jalankan: node --experimental-strip-types selfcheck-leaderboard.mjs
 */
import assert from 'node:assert/strict';
import {
  INVITE_CODE_PATTERN,
  buildLocalLeaderboard,
  generateInviteCode,
  groupCreateSchema,
  isValidInviteCode,
  joinGroupSchema,
  normalizeInviteCode,
} from './src/utils/groupValidation.ts';

// Kode undangan: mirror CHECK docs/schema.md '^[A-Z0-9]{6}$'
assert.equal(INVITE_CODE_PATTERN.source, '^[A-Z0-9]{6}$');
assert.ok(isValidInviteCode('ERG94X'));
assert.ok(!isValidInviteCode('erg94x')); // belum dinormalisasi
assert.equal(normalizeInviteCode(' erg94x '), 'ERG94X');
assert.ok(isValidInviteCode(normalizeInviteCode(' erg94x ')));

// Form buat grup: nama 2-80 karakter (mirror GroupCreateRequest backend)
assert.throws(() => groupCreateSchema.parse({ name: '' }));
assert.throws(() => groupCreateSchema.parse({ name: 'T' }));
assert.throws(() => groupCreateSchema.parse({ name: 'x'.repeat(81) }));
assert.equal(
  groupCreateSchema.parse({ name: '  Tim Skripsi TI UIR  ' }).name,
  'Tim Skripsi TI UIR',
);

// Form gabung grup: kode 6 karakter A-Z0-9 setelah normalisasi (mirror JoinGroupRequest)
assert.throws(() => joinGroupSchema.parse({ invite_code: '' }));
assert.throws(() => joinGroupSchema.parse({ invite_code: 'ERG94' })); // 5 karakter
assert.throws(() => joinGroupSchema.parse({ invite_code: 'ERG94X2' })); // 7 karakter
assert.throws(() => joinGroupSchema.parse({ invite_code: 'ERG-94' }));
assert.equal(joinGroupSchema.parse({ invite_code: 'erg94x' }).invite_code, 'erg94x');

// Generator kode fallback: 6 karakter, alphabet tanpa 0/O dan 1/I (sama dengan backend)
for (let i = 0; i < 200; i += 1) {
  assert.ok(INVITE_CODE_PATTERN.test(generateInviteCode()));
}

// Fallback demo lokal: 1 entri peringkat 1, nilai negatif di-clamp ke 0
const board = buildLocalLeaderboard({
  groupId: 'g1',
  groupName: 'Tim Demo',
  inviteCode: 'ERG94X',
  userId: 'user-1',
  fullName: 'Demo Mahasiswa ErgoPulse',
  dailyStreak: 3,
  weeklyMet: 120.5,
  weeklyStretchMin: -4,
});
assert.equal(board.total_members, 1);
assert.equal(board.entries.length, 1);
assert.equal(board.entries[0].rank, 1);
assert.equal(board.entries[0].user_id, 'user-1');
assert.equal(board.entries[0].daily_streak, 3);
assert.equal(board.entries[0].weekly_met, 120.5);
assert.equal(board.entries[0].weekly_stretch_min, 0);
assert.equal(board.group.invite_code, 'ERG94X');

console.log('PASS selfcheck-leaderboard');