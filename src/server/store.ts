import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AdminParticipant, EventInfo } from '../types.ts';

export interface StoredParticipant extends AdminParticipant {
  normalizedName: string;
}

export interface AdminCredential {
  salt: string;
  hash: string;
}

export interface StoreData {
  event: EventInfo;
  participants: StoredParticipant[];
  assignments: Record<string, string>;
  drawGeneratedAt: string | null;
  adminCredential: AdminCredential | null;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');

const DEFAULT_STORE: StoreData = {
  event: {
    title: 'Amigo Secreto 2026',
    budget: '',
    exchangeDate: '',
    notes: '',
  },
  participants: [],
  assignments: {},
  drawGeneratedAt: null,
  adminCredential: null,
};

export function normalizeName(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function cleanDisplayName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function loadStore(): StoreData {
  ensureDataDir();
  if (!fs.existsSync(STORE_PATH)) {
    saveStore(DEFAULT_STORE);
    return structuredClone(DEFAULT_STORE);
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    return {
      event: {
        title: typeof parsed.event?.title === 'string' && parsed.event.title.trim()
          ? parsed.event.title
          : DEFAULT_STORE.event.title,
        budget: typeof parsed.event?.budget === 'string' ? parsed.event.budget : '',
        exchangeDate: typeof parsed.event?.exchangeDate === 'string' ? parsed.event.exchangeDate : '',
        notes: typeof parsed.event?.notes === 'string' ? parsed.event.notes : '',
      },
      participants: Array.isArray(parsed.participants)
        ? parsed.participants.map((p) => ({
            ...p,
            accessCode: typeof p.accessCode === 'string' ? p.accessCode : null,
            inviteToken: typeof p.inviteToken === 'string' ? p.inviteToken : null,
          }))
        : [],
      assignments: parsed.assignments && typeof parsed.assignments === 'object' ? parsed.assignments : {},
      drawGeneratedAt: typeof parsed.drawGeneratedAt === 'string' ? parsed.drawGeneratedAt : null,
      adminCredential:
        parsed.adminCredential &&
        typeof parsed.adminCredential.salt === 'string' &&
        typeof parsed.adminCredential.hash === 'string'
          ? parsed.adminCredential
          : null,
    };
  } catch {
    return structuredClone(DEFAULT_STORE);
  }
}

export function saveStore(data: StoreData): void {
  ensureDataDir();
  const tmpPath = path.resolve(DATA_DIR, `store.${crypto.randomUUID()}.tmp`);
  if (!tmpPath.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid store path');
  }
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

/**
 * Generates a uniform random derangement using crypto.randomInt:
 * - Nobody draws themselves (giver !== receiver)
 * - Every participant is drawn by exactly one other participant (strict bijection)
 */
export function generateDerangement(participantIds: string[]): Record<string, string> {
  const n = participantIds.length;
  if (n < 2) {
    throw new Error('São necessários pelo menos 2 participantes para o sorteio.');
  }
  if (new Set(participantIds).size !== n) {
    throw new Error('IDs de participantes duplicados.');
  }

  let shuffled = [...participantIds];
  let found = false;

  // Expected attempts for random derangement is ~2.718 (1 / e^-1) for any N >= 2.
  for (let attempt = 0; attempt < 250; attempt++) {
    shuffled = [...participantIds];
    for (let i = n - 1; i > 0; i--) {
      const j = crypto.randomInt(i + 1);
      const tmp = shuffled[i];
      shuffled[i] = shuffled[j];
      shuffled[j] = tmp;
    }

    let valid = true;
    for (let i = 0; i < n; i++) {
      if (shuffled[i] === participantIds[i]) {
        valid = false;
        break;
      }
    }
    if (valid) {
      found = true;
      break;
    }
  }

  // Deterministic cyclic shift fallback if rejection sampling somehow misses 250 times
  if (!found) {
    const offset = crypto.randomInt(1, n);
    shuffled = participantIds.map((_, idx) => participantIds[(idx + offset) % n]);
  }

  const assignments: Record<string, string> = {};
  for (let i = 0; i < n; i++) {
    const giver = participantIds[i];
    const receiver = shuffled[i];
    if (giver === receiver) {
      throw new Error('Falha na validação do sorteio: participante tirou a si mesmo.');
    }
    assignments[giver] = receiver;
  }

  // Verify strict bijection: no two givers draw the same receiver
  if (new Set(Object.values(assignments)).size !== n) {
    throw new Error('Falha na validação do sorteio: destinatário duplicado.');
  }

  return assignments;
}

export function hashPassword(password: string): AdminCredential {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

export function verifyPasswordHash(password: string, credential: AdminCredential): boolean {
  const derived = crypto.scryptSync(password, credential.salt, 64);
  const stored = Buffer.from(credential.hash, 'hex');
  if (derived.length !== stored.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, stored);
}

export function verifyEnvPasscode(candidate: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateAccessCode(length = 6): string {
  let code = '';
  for (let i = 0; i < length; i++) {
    code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  }
  return code;
}

export function normalizeAccessCode(raw: string): string {
  return raw.trim().replace(/[\s-]+/g, '').toUpperCase();
}

export function verifyAccessCode(candidate: string, expected: string | null): boolean {
  if (!expected) return false;
  const normCandidate = normalizeAccessCode(candidate);
  const normExpected = normalizeAccessCode(expected);
  if (!normCandidate || normCandidate.length !== normExpected.length) {
    return false;
  }
  const a = crypto.createHash('sha256').update(normCandidate).digest();
  const b = crypto.createHash('sha256').update(normExpected).digest();
  return crypto.timingSafeEqual(a, b);
}

export function generateInviteToken(): string {
  return crypto.randomBytes(16).toString('base64url');
}

export function verifyInviteToken(candidate: string, expected: string | null): boolean {
  if (!expected) return false;
  const trimmed = candidate.trim();
  if (!trimmed || trimmed.length !== expected.length) {
    return false;
  }
  const a = crypto.createHash('sha256').update(trimmed).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}
