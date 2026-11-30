import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Shuffle,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type { AdminAuthStatusResponse, AdminParticipant, AdminStateResponse } from '../types.ts';

interface AdminViewProps {
  token: string | null;
  onSetToken: (token: string | null) => void;
  onStatusChanged: () => Promise<void>;
}

export function AdminView({ token, onSetToken, onStatusChanged }: AdminViewProps) {
  const [authStatus, setAuthStatus] = useState<AdminAuthStatusResponse | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [adminState, setAdminState] = useState<AdminStateResponse | null>(null);
  const [loadingState, setLoadingState] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // Add participants state
  const [addMode, setAddMode] = useState<'single' | 'bulk'>('single');
  const [singleName, setSingleName] = useState('');
  const [bulkNames, setBulkNames] = useState('');
  const [addingParticipants, setAddingParticipants] = useState(false);

  // Event details form
  const [eventTitle, setEventTitle] = useState('');
  const [eventBudget, setEventBudget] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [eventNotes, setEventNotes] = useState('');
  const [savingEvent, setSavingEvent] = useState(false);

  // Draw & confirm states
  const [drawing, setDrawing] = useState(false);
  const [confirmRedraw, setConfirmRedraw] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showCodes, setShowCodes] = useState(true);
  const [copiedParticipantId, setCopiedParticipantId] = useState<string | null>(null);
  const [copiedLinkParticipantId, setCopiedLinkParticipantId] = useState<string | null>(null);

  const fetchAuthStatus = useCallback(async () => {
    setAuthLoading(true);
    try {
      const res = await fetch('/api/admin/auth-status');
      if (res.ok) {
        const data = (await res.json()) as AdminAuthStatusResponse;
        setAuthStatus(data);
      }
    } catch {
      setAuthError('Não foi possível verificar o status de acesso.');
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const fetchAdminState = useCallback(
    async (authToken: string) => {
      setLoadingState(true);
      setActionError(null);
      try {
        const res = await fetch('/api/admin/state', {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (res.status === 401) {
          onSetToken(null);
          return;
        }
        const data = (await res.json()) as AdminStateResponse;
        setAdminState(data);
        setEventTitle(data.event.title);
        setEventBudget(data.event.budget);
        setEventDate(data.event.exchangeDate);
        setEventNotes(data.event.notes);
      } catch {
        setActionError('Erro ao carregar dados do painel.');
      } finally {
        setLoadingState(false);
      }
    },
    [onSetToken],
  );

  useEffect(() => {
    void fetchAuthStatus();
  }, [fetchAuthStatus]);

  useEffect(() => {
    if (token) {
      void fetchAdminState(token);
    }
  }, [token, fetchAdminState]);

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!passwordInput.trim()) {
      setAuthError('Digite uma senha.');
      return;
    }
    setAuthSubmitting(true);
    setAuthError(null);

    const endpoint = authStatus?.configured ? '/api/admin/login' : '/api/admin/setup';
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passwordInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Falha na autenticação.');
        await fetchAuthStatus();
        return;
      }
      setPasswordInput('');
      onSetToken(data.token as string);
      await fetchAuthStatus();
    } catch {
      setAuthError('Erro de conexão com o servidor.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    if (token) {
      try {
        await fetch('/api/admin/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // Ignore network errors on logout
      }
    }
    onSetToken(null);
    setAdminState(null);
  };

  const handleAddParticipants = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;

    const names =
      addMode === 'single'
        ? [singleName]
        : bulkNames
            .split(/[\n,;]+/)
            .map((n) => n.trim())
            .filter(Boolean);

    if (names.length === 0 || (addMode === 'single' && !singleName.trim())) {
      setActionError('Digite pelo menos um nome para adicionar.');
      return;
    }

    setAddingParticipants(true);
    setActionError(null);
    setActionNotice(null);

    try {
      const res = await fetch('/api/admin/participants', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ names }),
      });
      const data = await res.json();
      if (res.status === 401) {
        onSetToken(null);
        return;
      }
      if (!res.ok) {
        setActionError(data.error || 'Não foi possível adicionar.');
        return;
      }

      setAdminState(data as AdminStateResponse);
      setSingleName('');
      setBulkNames('');
      setConfirmRedraw(false);

      const msgs: string[] = [];
      if (data.addedCount > 0) {
        msgs.push(
          `${data.addedCount} ${data.addedCount === 1 ? 'participante adicionado' : 'participantes adicionados'}.`,
        );
      }
      if (Array.isArray(data.duplicates) && data.duplicates.length > 0) {
        msgs.push(`Ignorados por duplicidade: ${data.duplicates.join(', ')}.`);
      }
      if (data.drawInvalidated) {
        msgs.push('Como a lista mudou, clique em "Sortear Amigo Secreto" novamente.');
      }
      setActionNotice(msgs.join(' '));
      await onStatusChanged();
    } catch {
      setActionError('Erro de conexão ao adicionar participantes.');
    } finally {
      setAddingParticipants(false);
    }
  };

  const handleRemoveParticipant = async (id: string) => {
    if (!token) return;
    setActionError(null);
    setActionNotice(null);
    try {
      const res = await fetch(`/api/admin/participants/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.status === 401) {
        onSetToken(null);
        return;
      }
      if (!res.ok) {
        setActionError(data.error || 'Erro ao remover participante.');
        return;
      }
      setAdminState(data as AdminStateResponse);
      if (data.drawInvalidated) {
        setActionNotice('Participante removido. Gere o sorteio novamente quando terminar a lista.');
      }
      await onStatusChanged();
    } catch {
      setActionError('Erro de conexão ao remover participante.');
    }
  };

  const handleClearAll = async () => {
    if (!token) return;
    setActionError(null);
    setActionNotice(null);
    try {
      const res = await fetch('/api/admin/participants', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.status === 401) {
        onSetToken(null);
        return;
      }
      if (!res.ok) {
        setActionError(data.error || 'Erro ao limpar participantes.');
        return;
      }
      setAdminState(data as AdminStateResponse);
      setConfirmClearAll(false);
      setConfirmRedraw(false);
      setActionNotice('Lista de participantes limpa.');
      await onStatusChanged();
    } catch {
      setActionError('Erro de conexão ao limpar lista.');
    }
  };

  const handleDraw = async () => {
    if (!token) return;
    if (adminState?.drawReady && adminState.revealedCount > 0 && !confirmRedraw) {
      setConfirmRedraw(true);
      return;
    }

    setDrawing(true);
    setActionError(null);
    setActionNotice(null);
    try {
      const res = await fetch('/api/admin/draw', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.status === 401) {
        onSetToken(null);
        return;
      }
      if (!res.ok) {
        setActionError(data.error || 'Erro ao realizar sorteio.');
        return;
      }
      setAdminState(data as AdminStateResponse);
      setConfirmRedraw(false);
      setActionNotice(
        'Sorteio realizado! Envie para cada participante o nome cadastrado e o código secreto individual listado abaixo.',
      );
      await onStatusChanged();
    } catch {
      setActionError('Erro de conexão ao gerar sorteio.');
    } finally {
      setDrawing(false);
    }
  };

  const handleSaveEvent = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSavingEvent(true);
    setActionError(null);
    setActionNotice(null);
    try {
      const res = await fetch('/api/admin/event', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: eventTitle,
          budget: eventBudget,
          exchangeDate: eventDate,
          notes: eventNotes,
        }),
      });
      const data = await res.json();
      if (res.status === 401) {
        onSetToken(null);
        return;
      }
      if (!res.ok) {
        setActionError(data.error || 'Erro ao salvar detalhes.');
        return;
      }
      setAdminState(data as AdminStateResponse);
      setActionNotice('Detalhes do evento atualizados.');
      await onStatusChanged();
    } catch {
      setActionError('Erro de conexão ao salvar detalhes.');
    } finally {
      setSavingEvent(false);
    }
  };

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const buildPersonalUrl = (inviteToken: string) =>
    `${window.location.origin}/?convite=${encodeURIComponent(inviteToken)}`;

  const handleCopyPersonalLink = async (participant: AdminParticipant) => {
    if (!participant.inviteToken) return;
    try {
      await navigator.clipboard.writeText(buildPersonalUrl(participant.inviteToken));
      setCopiedLinkParticipantId(participant.id);
      setTimeout(() => {
        setCopiedLinkParticipantId((current) => (current === participant.id ? null : current));
      }, 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleCopyInvite = async (participant: AdminParticipant) => {
    if (!participant.accessCode && !participant.inviteToken) return;
    const title = adminState?.event.title || 'Amigo Secreto';
    const link = participant.inviteToken
      ? buildPersonalUrl(participant.inviteToken)
      : window.location.origin;
    const lines = [
      `Olá ${participant.name}! Participe do ${title}:`,
      `Seu link exclusivo: ${link}`,
    ];
    if (participant.accessCode) {
      lines.push(`(Ou acesse ${window.location.origin} com nome "${participant.name}" e código ${participant.accessCode})`);
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedParticipantId(participant.id);
      setTimeout(() => {
        setCopiedParticipantId((current) => (current === participant.id ? null : current));
      }, 2000);
    } catch {
      // Fallback ignored
    }
  };

  // Unauthenticated gate (Setup on first run or Login)
  if (!token) {
    return (
      <section className="mx-auto max-w-lg px-4 sm:px-6 py-12 md:py-16">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-lg bg-[#0F3D2E]/10 text-[#0F3D2E] flex items-center justify-center shrink-0">
              {authStatus?.configured ? (
                <Lock className="w-5 h-5" />
              ) : (
                <KeyRound className="w-5 h-5" />
              )}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold text-slate-900">
                {authLoading
                  ? 'Verificando acesso...'
                  : authStatus?.configured
                    ? 'Acesso do Organizador'
                    : 'Configurar Painel Admin'}
              </h1>
              <p className="text-xs text-slate-500">
                {authStatus?.configured
                  ? 'Área protegida para gerenciar participantes e sorteio'
                  : 'Primeiro acesso · Defina uma senha para proteger o sorteio'}
              </p>
            </div>
          </div>

          {!authLoading && (
            <form onSubmit={handleAuthSubmit} className="space-y-4 mt-6">
              <p className="text-sm text-slate-600 leading-relaxed">
                {authStatus?.configured
                  ? 'Digite a senha de organizador para adicionar participantes ou gerar o sorteio.'
                  : 'Crie uma senha simples para evitar que participantes entrem na aba Admin e alterem o sorteio.'}
              </p>

              <div>
                <label
                  htmlFor="admin-password"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  {authStatus?.configured ? 'Senha do organizador' : 'Nova senha (mín. 4 caracteres)'}
                </label>
                <div className="relative">
                  <input
                    id="admin-password"
                    type={showPassword ? 'text' : 'password'}
                    value={passwordInput}
                    onChange={(e) => {
                      setPasswordInput(e.target.value);
                      if (authError) setAuthError(null);
                    }}
                    placeholder="Digite sua senha"
                    className="w-full pr-11 pl-4 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {authError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800"
                >
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{authError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full py-2.5 px-5 rounded-lg bg-[#0F3D2E] hover:bg-[#0B2E22] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                {authSubmitting
                  ? 'Validando...'
                  : authStatus?.configured
                    ? 'Entrar no painel'
                    : 'Criar senha e entrar'}
              </button>
            </form>
          )}
        </div>
      </section>
    );
  }

  const participants = adminState?.participants ?? [];
  const drawReady = Boolean(adminState?.drawReady);

  return (
    <section className="mx-auto max-w-5xl px-4 sm:px-6 py-8 md:py-10">
      {/* Admin Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-slate-900">
            Painel do Organizador
          </h1>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-slate-500 tabular-nums mt-1">
            <span>
              {participants.length} {participants.length === 1 ? 'participante' : 'participantes'}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {drawReady
                ? `Sorteio pronto (${adminState?.revealedCount ?? 0}/${participants.length} visualizaram)`
                : 'Sorteio pendente'}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Bloquear Admin
        </button>
      </div>

      {/* Feedback alerts */}
      {actionError && (
        <div
          role="alert"
          className="mt-6 flex items-start gap-2.5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800"
        >
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{actionError}</span>
        </div>
      )}

      {actionNotice && (
        <div
          role="status"
          className="mt-6 flex items-start gap-2.5 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900"
        >
          <Check className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <span>{actionNotice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 mt-8 items-start">
        {/* Left Column: Participants & Draw */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <h2 className="font-serif text-xl font-semibold text-slate-900">Participantes</h2>

              {/* Segmented control for single vs bulk add */}
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setAddMode('single')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    addMode === 'single'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Um por vez
                </button>
                <button
                  type="button"
                  onClick={() => setAddMode('bulk')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    addMode === 'bulk'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Vários de uma vez
                </button>
              </div>
            </div>

            <form onSubmit={handleAddParticipants} className="space-y-3">
              {addMode === 'single' ? (
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    value={singleName}
                    onChange={(e) => setSingleName(e.target.value)}
                    placeholder="Nome do participante (ex: Mariana Silva)"
                    maxLength={80}
                    className="flex-1 px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
                  />
                  <button
                    type="submit"
                    disabled={addingParticipants}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Adicionar
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <textarea
                    rows={4}
                    value={bulkNames}
                    onChange={(e) => setBulkNames(e.target.value)}
                    placeholder={'Cole os nomes separados por vírgula ou um por linha:\nAna Clara\nBruno Henrique\nCamila Souza'}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
                  />
                  <button
                    type="submit"
                    disabled={addingParticipants}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" />
                    Adicionar lista
                  </button>
                </div>
              )}
            </form>

            {/* Participant list */}
            <div className="mt-6 border-t border-slate-200 pt-4">
              {drawReady && participants.length > 0 && (
                <div className="flex items-center justify-between gap-4 pb-3 mb-1 border-b border-slate-100">
                  <span className="text-xs font-medium text-slate-500">
                    Envie o código secreto no privado para cada participante
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowCodes((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {showCodes ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    {showCodes ? 'Ocultar códigos' : 'Mostrar códigos'}
                  </button>
                </div>
              )}

              {loadingState ? (
                <div className="space-y-2.5 py-2">
                  <div className="h-10 bg-slate-100 rounded-lg animate-pulse" />
                  <div className="h-10 bg-slate-100 rounded-lg animate-pulse" />
                  <div className="h-10 bg-slate-100 rounded-lg animate-pulse" />
                </div>
              ) : participants.length === 0 ? (
                <div className="py-8 text-center">
                  <Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <p className="text-sm font-medium text-slate-700">
                    Nenhum participante cadastrado ainda
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Adicione pelo menos 2 pessoas acima para liberar o sorteio.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {participants.map((p, index) => (
                    <li
                      key={p.id}
                      className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 py-2.5 min-h-[44px]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="font-mono text-xs text-slate-400 tabular-nums w-6 shrink-0">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <span className="text-sm font-medium text-slate-900 truncate">
                          {p.name}
                        </span>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        {drawReady && p.accessCode && (
                          <>
                            <span className="font-mono text-xs font-medium tracking-wider text-slate-700 tabular-nums">
                              {showCodes ? p.accessCode : '••••••'}
                            </span>
                            <span aria-hidden="true" className="text-slate-300">
                              ·
                            </span>
                          </>
                        )}
                        {drawReady && (
                          <span
                            className={`text-xs font-medium whitespace-nowrap ${
                              p.revealedAt ? 'text-[#0F3D2E]' : 'text-slate-400'
                            }`}
                          >
                            {p.revealedAt ? 'Já visualizou' : 'Aguardando'}
                          </span>
                        )}
                        {drawReady && p.inviteToken && (
                          <button
                            type="button"
                            onClick={() => void handleCopyPersonalLink(p)}
                            title={`Copiar link exclusivo de ${p.name}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {copiedLinkParticipantId === p.id ? (
                              <>
                                <Check className="w-3 h-3 text-[#0F3D2E]" />
                                Link copiado
                              </>
                            ) : (
                              <>
                                <Link2 className="w-3 h-3" />
                                Link único
                              </>
                            )}
                          </button>
                        )}
                        {drawReady && (p.accessCode || p.inviteToken) && (
                          <button
                            type="button"
                            onClick={() => void handleCopyInvite(p)}
                            title={`Copiar mensagem de convite pronta para ${p.name}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {copiedParticipantId === p.id ? (
                              <>
                                <Check className="w-3 h-3 text-[#0F3D2E]" />
                                Copiado
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                Convite
                              </>
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleRemoveParticipant(p.id)}
                          aria-label={`Remover ${p.name}`}
                          className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Draw Controls */}
            <div className="mt-6 pt-5 border-t border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => void handleDraw()}
                  disabled={drawing || participants.length < 2}
                  className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    confirmRedraw
                      ? 'bg-[#B91C1C] hover:bg-[#991B1B]'
                      : 'bg-[#0F3D2E] hover:bg-[#0B2E22]'
                  }`}
                >
                  {drawReady ? (
                    <RefreshCw className="w-4 h-4" />
                  ) : (
                    <Shuffle className="w-4 h-4" />
                  )}
                  {drawing
                    ? 'Sorteando...'
                    : confirmRedraw
                      ? 'Confirmar novo sorteio'
                      : drawReady
                        ? 'Refazer sorteio'
                        : 'Sortear Amigo Secreto'}
                </button>

                {participants.length > 0 && (
                  <div className="flex items-center gap-2">
                    {confirmRedraw && (
                      <button
                        type="button"
                        onClick={() => setConfirmRedraw(false)}
                        className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                      >
                        Cancelar
                      </button>
                    )}

                    {!confirmClearAll ? (
                      <button
                        type="button"
                        onClick={() => setConfirmClearAll(true)}
                        className="px-3 py-2 rounded-lg text-xs font-medium text-slate-500 hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Limpar lista
                      </button>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleClearAll()}
                          className="px-3 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                        >
                          Confirmar limpeza
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClearAll(false)}
                          className="px-2.5 py-2 rounded-lg border border-slate-200 text-xs text-slate-600 hover:bg-slate-50 cursor-pointer"
                        >
                          Não
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <p className="text-xs text-slate-500 leading-relaxed">
                O sorteio garante matematicamente que ninguém tira a si mesmo e que nenhuma pessoa é sorteada duas vezes. Os pares permanecem secretos inclusive no painel administrativo.
              </p>
            </div>
          </div>
        </div>

        {/* Right Column: Event Info & Sharing */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6">
            <h2 className="font-serif text-xl font-semibold text-slate-900 mb-4">
              Compartilhar com o grupo
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed mb-4">
              Envie o link abaixo para os participantes. Cada pessoa entra, digita seu nome e descobre quem tirou.
            </p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={typeof window !== 'undefined' ? window.location.origin : ''}
                aria-label="Link do sorteio"
                className="flex-1 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 font-mono text-xs text-slate-600 select-all focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void handleCopyShareLink()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#0F3D2E]" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copiar
                  </>
                )}
              </button>
            </div>
          </div>

          <form
            onSubmit={handleSaveEvent}
            className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
          >
            <h2 className="font-serif text-xl font-semibold text-slate-900">
              Detalhes do evento
            </h2>

            <div>
              <label htmlFor="event-title" className="block text-xs font-semibold text-slate-700 mb-1">
                Nome do evento
              </label>
              <input
                id="event-title"
                type="text"
                value={eventTitle}
                onChange={(e) => setEventTitle(e.target.value)}
                maxLength={80}
                placeholder="Ex: Amigo Secreto da Firma"
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="event-budget" className="block text-xs font-semibold text-slate-700 mb-1">
                  Valor sugerido (opcional)
                </label>
                <input
                  id="event-budget"
                  type="text"
                  value={eventBudget}
                  onChange={(e) => setEventBudget(e.target.value)}
                  maxLength={60}
                  placeholder="Ex: R$ 50,00"
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
                />
              </div>
              <div>
                <label htmlFor="event-date" className="block text-xs font-semibold text-slate-700 mb-1">
                  Data da troca (opcional)
                </label>
                <input
                  id="event-date"
                  type="text"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  maxLength={60}
                  placeholder="Ex: 20/12 às 19h"
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="event-notes" className="block text-xs font-semibold text-slate-700 mb-1">
                Regras ou recados (opcional)
              </label>
              <textarea
                id="event-notes"
                rows={3}
                value={eventNotes}
                onChange={(e) => setEventNotes(e.target.value)}
                maxLength={400}
                placeholder="Ex: Dicas de presente no grupo do WhatsApp."
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
              />
            </div>

            <button
              type="submit"
              disabled={savingEvent}
              className="w-full py-2.5 px-4 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-900 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              {savingEvent ? 'Salvando...' : 'Salvar detalhes'}
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
