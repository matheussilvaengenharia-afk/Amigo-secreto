import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  cleanDisplayName,
  generateAccessCode,
  generateDerangement,
  generateInviteToken,
  hashPassword,
  loadStore,
  normalizeName,
  saveStore,
  verifyAccessCode,
  verifyEnvPasscode,
  verifyInviteToken,
  verifyPasswordHash,
  type StoreData,
} from './src/server/store.ts';
import type { AdminParticipant, AdminStateResponse, PublicStatusResponse } from './src/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_PARTICIPANTS = 200;

const activeSessions = new Map<string, number>();
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
const participantAttempts = new Map<string, { count: number; resetAt: number }>();

function getEnvPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

function pruneSessions(): void {
  const now = Date.now();
  for (const [token, expiresAt] of activeSessions.entries()) {
    if (expiresAt <= now) {
      activeSessions.delete(token);
    }
  }
}

function issueSessionToken(): string {
  pruneSessions();
  const token = crypto.randomBytes(32).toString('hex');
  activeSessions.set(token, Date.now() + SESSION_TTL_MS);
  return token;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) {
    return null;
  }
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  pruneSessions();
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Sessão de administrador necessária.' });
    return;
  }
  const expiresAt = activeSessions.get(token);
  if (!expiresAt || expiresAt <= Date.now()) {
    activeSessions.delete(token);
    res.status(401).json({ error: 'Sessão expirada. Faça login novamente.' });
    return;
  }
  activeSessions.set(token, Date.now() + SESSION_TTL_MS);
  next();
}

function toAdminParticipants(store: StoreData): AdminParticipant[] {
  return store.participants.map(({ id, name, revealedAt, createdAt, accessCode, inviteToken }) => ({
    id,
    name,
    revealedAt,
    createdAt,
    accessCode: accessCode ?? null,
    inviteToken: inviteToken ?? null,
  }));
}

function toAdminState(store: StoreData): AdminStateResponse {
  const participants = toAdminParticipants(store);
  const revealedCount = participants.filter((p) => p.revealedAt !== null).length;
  return {
    event: store.event,
    participants,
    drawReady: Boolean(store.drawGeneratedAt) && Object.keys(store.assignments).length === participants.length && participants.length >= 2,
    drawGeneratedAt: store.drawGeneratedAt,
    revealedCount,
  };
}

function toPublicStatus(store: StoreData): PublicStatusResponse {
  const participantCount = store.participants.length;
  const revealedCount = store.participants.filter((p) => p.revealedAt !== null).length;
  const drawReady =
    Boolean(store.drawGeneratedAt) &&
    Object.keys(store.assignments).length === participantCount &&
    participantCount >= 2;
  return {
    event: store.event,
    participantCount,
    revealedCount,
    drawReady,
    drawGeneratedAt: store.drawGeneratedAt,
  };
}

function checkLoginRateLimit(ip: string): boolean {
  const now = Date.now();
  const record = loginAttempts.get(ip);
  if (!record || record.resetAt <= now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 });
    return true;
  }
  if (record.count >= 15) {
    return false;
  }
  record.count += 1;
  return true;
}

function checkParticipantRateLimit(ip: string): boolean {
  const now = Date.now();
  const record = participantAttempts.get(ip);
  if (!record || record.resetAt <= now) {
    participantAttempts.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 });
    return true;
  }
  if (record.count >= 25) {
    return false;
  }
  record.count += 1;
  return true;
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  // Public status (no participant names or assignments exposed)
  app.get('/api/public/status', (_req, res) => {
    const store = loadStore();
    res.json(toPublicStatus(store));
  });

  // Participant step 1: verify name + personal secret code without revealing match yet
  app.post('/api/participant/lookup', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkParticipantRateLimit(ip)) {
      res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' });
      return;
    }

    const rawName = req.body?.name;
    const rawCode = req.body?.code;
    if (typeof rawName !== 'string' || !rawName.trim()) {
      res.status(400).json({ error: 'Digite seu nome para consultar o sorteio.' });
      return;
    }
    if (typeof rawCode !== 'string' || !rawCode.trim()) {
      res.status(400).json({ error: 'Digite o seu código secreto enviado pelo organizador.' });
      return;
    }
    if (rawName.length > 80 || rawCode.length > 32) {
      res.status(400).json({ error: 'Dados inválidos.' });
      return;
    }

    const store = loadStore();
    const drawReady =
      Boolean(store.drawGeneratedAt) &&
      store.participants.length >= 2 &&
      Object.keys(store.assignments).length === store.participants.length;

    if (!drawReady) {
      res.status(409).json({
        error: 'O sorteio ainda não foi realizado pelo organizador.',
      });
      return;
    }

    const target = normalizeName(rawName);
    const participant = store.participants.find((p) => p.normalizedName === target);
    if (!participant || !verifyAccessCode(rawCode, participant.accessCode)) {
      res.status(401).json({
        error: 'Nome ou código secreto incorreto. Confira os dados enviados pelo organizador.',
      });
      return;
    }

    participantAttempts.delete(ip);
    res.json({
      participant: {
        id: participant.id,
        name: participant.name,
        alreadyRevealed: participant.revealedAt !== null,
      },
      event: store.event,
    });
  });

  // Participant step 1b: verify unique personal invite link token without revealing match yet
  app.post('/api/participant/lookup-token', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkParticipantRateLimit(ip)) {
      res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' });
      return;
    }

    const rawToken = req.body?.token;
    if (typeof rawToken !== 'string' || !rawToken.trim() || rawToken.length > 64) {
      res.status(400).json({ error: 'Link individual inválido.' });
      return;
    }

    const store = loadStore();
    const drawReady =
      Boolean(store.drawGeneratedAt) &&
      store.participants.length >= 2 &&
      Object.keys(store.assignments).length === store.participants.length;

    if (!drawReady) {
      res.status(409).json({
        error: 'O sorteio ainda não foi realizado ou foi reiniciado pelo organizador.',
      });
      return;
    }

    const participant = store.participants.find((p) => verifyInviteToken(rawToken, p.inviteToken));
    if (!participant) {
      res.status(401).json({
        error: 'Este link individual é inválido ou foi substituído por um novo sorteio.',
      });
      return;
    }

    participantAttempts.delete(ip);
    res.json({
      participant: {
        id: participant.id,
        name: participant.name,
        alreadyRevealed: participant.revealedAt !== null,
      },
      event: store.event,
    });
  });

  // Participant step 2: re-verify code or invite token and reveal ONLY the single assigned friend
  app.post('/api/participant/reveal', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkParticipantRateLimit(ip)) {
      res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' });
      return;
    }

    const participantId = req.body?.participantId;
    const rawCode = req.body?.code;
    const rawToken = req.body?.token;
    const hasCode = typeof rawCode === 'string' && rawCode.trim().length > 0;
    const hasToken = typeof rawToken === 'string' && rawToken.trim().length > 0;

    if (typeof participantId !== 'string' || !participantId.trim() || (!hasCode && !hasToken)) {
      res.status(400).json({ error: 'Credenciais de acesso inválidas.' });
      return;
    }

    const store = loadStore();
    const drawReady =
      Boolean(store.drawGeneratedAt) &&
      store.participants.length >= 2 &&
      Object.keys(store.assignments).length === store.participants.length;

    if (!drawReady) {
      res.status(409).json({ error: 'O sorteio ainda não foi realizado.' });
      return;
    }

    const giver = store.participants.find((p) => p.id === participantId);
    const codeValid = hasCode && verifyAccessCode(rawCode, giver?.accessCode ?? null);
    const tokenValid = hasToken && verifyInviteToken(rawToken, giver?.inviteToken ?? null);

    if (!giver || (!codeValid && !tokenValid)) {
      res.status(401).json({ error: 'Credencial inválida para este participante.' });
      return;
    }

    const receiverId = store.assignments[giver.id];
    const receiver = store.participants.find((p) => p.id === receiverId);
    if (!receiver || receiver.id === giver.id) {
      res.status(500).json({ error: 'Erro ao localizar o amigo sorteado.' });
      return;
    }

    if (!giver.revealedAt) {
      giver.revealedAt = new Date().toISOString();
      saveStore(store);
    }

    res.json({
      giverName: giver.name,
      receiverName: receiver.name,
      revealedAt: giver.revealedAt,
      event: store.event,
    });
  });

  // Admin auth status
  app.get('/api/admin/auth-status', (_req, res) => {
    const store = loadStore();
    const envPasscode = getEnvPasscode();
    res.json({
      configured: Boolean(envPasscode) || store.adminCredential !== null,
      usingEnvPasscode: Boolean(envPasscode),
    });
  });

  // First-run admin password setup (only available when no password/env passcode exists)
  app.post('/api/admin/setup', (req, res) => {
    const envPasscode = getEnvPasscode();
    const store = loadStore();
    if (envPasscode || store.adminCredential !== null) {
      res.status(409).json({ error: 'A senha de organizador já foi configurada.' });
      return;
    }

    const password = req.body?.password;
    if (typeof password !== 'string' || password.trim().length < 4 || password.length > 100) {
      res.status(400).json({ error: 'Escolha uma senha com pelo menos 4 caracteres.' });
      return;
    }

    store.adminCredential = hashPassword(password);
    saveStore(store);
    const token = issueSessionToken();
    res.status(201).json({ token });
  });

  // Admin login
  app.post('/api/admin/login', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkLoginRateLimit(ip)) {
      res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos.' });
      return;
    }

    const password = req.body?.password;
    if (typeof password !== 'string' || password.length === 0 || password.length > 100) {
      res.status(400).json({ error: 'Digite a senha do organizador.' });
      return;
    }

    const envPasscode = getEnvPasscode();
    const store = loadStore();

    let valid = false;
    if (envPasscode) {
      valid = verifyEnvPasscode(password, envPasscode);
    } else if (store.adminCredential) {
      valid = verifyPasswordHash(password, store.adminCredential);
    } else {
      res.status(409).json({ error: 'Nenhuma senha configurada ainda.' });
      return;
    }

    if (!valid) {
      res.status(401).json({ error: 'Senha incorreta.' });
      return;
    }

    loginAttempts.delete(ip);
    const token = issueSessionToken();
    res.json({ token });
  });

  app.post('/api/admin/logout', requireAdmin, (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      activeSessions.delete(token);
    }
    res.json({ ok: true });
  });

  // Admin state
  app.get('/api/admin/state', requireAdmin, (_req, res) => {
    const store = loadStore();
    res.json(toAdminState(store));
  });

  // Update event metadata
  app.put('/api/admin/event', requireAdmin, (req, res) => {
    const store = loadStore();
    const { title, budget, exchangeDate, notes } = req.body ?? {};

    if (typeof title === 'string') {
      const cleaned = cleanDisplayName(title);
      if (!cleaned || cleaned.length > 80) {
        res.status(400).json({ error: 'O nome do evento deve ter entre 1 e 80 caracteres.' });
        return;
      }
      store.event.title = cleaned;
    }
    if (typeof budget === 'string') {
      store.event.budget = budget.trim().slice(0, 60);
    }
    if (typeof exchangeDate === 'string') {
      store.event.exchangeDate = exchangeDate.trim().slice(0, 60);
    }
    if (typeof notes === 'string') {
      store.event.notes = notes.trim().slice(0, 400);
    }

    saveStore(store);
    res.json(toAdminState(store));
  });

  // Add one or multiple participants
  app.post('/api/admin/participants', requireAdmin, (req, res) => {
    const store = loadStore();
    const rawList: unknown[] = Array.isArray(req.body?.names)
      ? req.body.names
      : typeof req.body?.name === 'string'
        ? [req.body.name]
        : [];

    if (rawList.length === 0) {
      res.status(400).json({ error: 'Informe ao menos um nome de participante.' });
      return;
    }

    const existingNormalized = new Set(store.participants.map((p) => p.normalizedName));
    const added: string[] = [];
    const duplicates: string[] = [];

    for (const item of rawList) {
      if (typeof item !== 'string') continue;
      const cleaned = cleanDisplayName(item);
      if (!cleaned) continue;
      if (cleaned.length > 80) {
        res.status(400).json({ error: `O nome "${cleaned.slice(0, 20)}..." excede 80 caracteres.` });
        return;
      }
      const norm = normalizeName(cleaned);
      if (existingNormalized.has(norm)) {
        duplicates.push(cleaned);
        continue;
      }
      if (store.participants.length >= MAX_PARTICIPANTS) {
        res.status(400).json({ error: `Limite máximo de ${MAX_PARTICIPANTS} participantes atingido.` });
        return;
      }
      existingNormalized.add(norm);
      store.participants.push({
        id: crypto.randomUUID(),
        name: cleaned,
        normalizedName: norm,
        revealedAt: null,
        accessCode: null,
        inviteToken: null,
        createdAt: new Date().toISOString(),
      });
      added.push(cleaned);
    }

    if (added.length === 0) {
      res.status(409).json({
        error:
          duplicates.length > 0
            ? `Participante já cadastrado: ${duplicates.join(', ')}.`
            : 'Nenhum nome válido informado.',
      });
      return;
    }

    let drawInvalidated = false;
    if (store.drawGeneratedAt !== null || Object.keys(store.assignments).length > 0) {
      store.assignments = {};
      store.drawGeneratedAt = null;
      store.participants.forEach((p) => {
        p.revealedAt = null;
        p.accessCode = null;
        p.inviteToken = null;
      });
      drawInvalidated = true;
    }

    saveStore(store);
    res.status(201).json({
      ...toAdminState(store),
      addedCount: added.length,
      duplicates,
      drawInvalidated,
    });
  });

  // Remove a single participant
  app.delete('/api/admin/participants/:id', requireAdmin, (req, res) => {
    const id = req.params.id;
    const store = loadStore();
    const idx = store.participants.findIndex((p) => p.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Participante não encontrado.' });
      return;
    }

    store.participants.splice(idx, 1);

    let drawInvalidated = false;
    if (store.drawGeneratedAt !== null || Object.keys(store.assignments).length > 0) {
      store.assignments = {};
      store.drawGeneratedAt = null;
      store.participants.forEach((p) => {
        p.revealedAt = null;
        p.accessCode = null;
        p.inviteToken = null;
      });
      drawInvalidated = true;
    }

    saveStore(store);
    res.json({
      ...toAdminState(store),
      drawInvalidated,
    });
  });

  // Clear all participants
  app.delete('/api/admin/participants', requireAdmin, (_req, res) => {
    const store = loadStore();
    store.participants = [];
    store.assignments = {};
    store.drawGeneratedAt = null;
    saveStore(store);
    res.json(toAdminState(store));
  });

  // Execute or regenerate Secret Santa draw + unique codes and individual invite links
  app.post('/api/admin/draw', requireAdmin, (_req, res) => {
    const store = loadStore();
    if (store.participants.length < 2) {
      res.status(400).json({ error: 'Adicione pelo menos 2 participantes para realizar o sorteio.' });
      return;
    }

    const ids = store.participants.map((p) => p.id);
    const assignments = generateDerangement(ids);

    const usedCodes = new Set<string>();
    const usedTokens = new Set<string>();
    store.assignments = assignments;
    store.drawGeneratedAt = new Date().toISOString();
    store.participants.forEach((p) => {
      p.revealedAt = null;
      let code = generateAccessCode(6);
      while (usedCodes.has(code)) {
        code = generateAccessCode(6);
      }
      usedCodes.add(code);
      p.accessCode = code;

      let inviteToken = generateInviteToken();
      while (usedTokens.has(inviteToken)) {
        inviteToken = generateInviteToken();
      }
      usedTokens.add(inviteToken);
      p.inviteToken = inviteToken;
    });

    saveStore(store);
    res.json(toAdminState(store));
  });

  // Reset draw without deleting participants
  app.post('/api/admin/draw/reset', requireAdmin, (_req, res) => {
    const store = loadStore();
    store.assignments = {};
    store.drawGeneratedAt = null;
    store.participants.forEach((p) => {
      p.revealedAt = null;
      p.accessCode = null;
      p.inviteToken = null;
    });
    saveStore(store);
    res.json(toAdminState(store));
  });

  // Vite middleware in dev, static serving in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
