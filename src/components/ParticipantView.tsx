import { useEffect, useState, type FormEvent } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowRight, Check, EyeOff, Gift, KeyRound, Lock, RotateCcw, Search, AlertCircle } from 'lucide-react';
import type { LookupResponse, PublicStatusResponse, RevealResponse } from '../types.ts';

interface ParticipantViewProps {
  status: PublicStatusResponse | null;
  loadingStatus: boolean;
  onGoToAdmin: () => void;
  onRefreshStatus: () => Promise<void>;
}

type Step = 'ENTER_NAME' | 'CONFIRM_REVEAL' | 'REVEALED';

const ENVELOPE_IMAGE_URL = '/src/assets/images/secret_santa_envelope_1796057284296.jpg';

export function ParticipantView({
  status,
  loadingStatus,
  onGoToAdmin,
  onRefreshStatus,
}: ParticipantViewProps) {
  const [step, setStep] = useState<Step>('ENTER_NAME');
  const [nameInput, setNameInput] = useState('');
  const [codeInput, setCodeInput] = useState('');
  const [inviteToken, setInviteToken] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const t = params.get('convite');
    return t && t.trim() ? t.trim() : null;
  });
  const [resolvingInvite, setResolvingInvite] = useState(false);
  const [lookupData, setLookupData] = useState<LookupResponse | null>(null);
  const [revealData, setRevealData] = useState<RevealResponse | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    if (!inviteToken || loadingStatus || !status?.drawReady) return;
    let cancelled = false;

    const resolveToken = async () => {
      setResolvingInvite(true);
      setError(null);
      try {
        const res = await fetch('/api/participant/lookup-token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: inviteToken }),
        });
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setError(data.error || 'Link individual inválido.');
          setInviteToken(null);
          window.history.replaceState({}, '', window.location.pathname);
          return;
        }
        setLookupData(data as LookupResponse);
        setStep('CONFIRM_REVEAL');
      } catch {
        if (!cancelled) {
          setError('Erro de conexão ao validar seu link individual.');
        }
      } finally {
        if (!cancelled) {
          setResolvingInvite(false);
        }
      }
    };

    void resolveToken();
    return () => {
      cancelled = true;
    };
  }, [inviteToken, loadingStatus, status?.drawReady]);

  const handleLookup = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = nameInput.trim();
    const trimmedCode = codeInput.trim();
    if (!trimmedName) {
      setError('Digite o seu nome para continuar.');
      return;
    }
    if (!trimmedCode) {
      setError('Digite o seu código secreto enviado pelo organizador.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/participant/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmedName, code: trimmedCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Não foi possível localizar seu acesso.');
        return;
      }
      setLookupData(data as LookupResponse);
      setStep('CONFIRM_REVEAL');
    } catch {
      setError('Erro de conexão com o servidor. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReveal = async () => {
    if (!lookupData) return;
    setSubmitting(true);
    setError(null);
    try {
      const payload = inviteToken
        ? { participantId: lookupData.participant.id, token: inviteToken }
        : { participantId: lookupData.participant.id, code: codeInput.trim() };

      const res = await fetch('/api/participant/reveal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Não foi possível revelar o sorteio.');
        return;
      }
      setRevealData(data as RevealResponse);
      setStep('REVEALED');
      await onRefreshStatus();
    } catch {
      setError('Erro de conexão ao abrir o envelope. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setStep('ENTER_NAME');
    setNameInput('');
    setCodeInput('');
    setInviteToken(null);
    setLookupData(null);
    setRevealData(null);
    setError(null);
    if (typeof window !== 'undefined' && window.location.search) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  };

  const eventTitle = status?.event.title || 'Amigo Secreto';
  const drawReady = Boolean(status?.drawReady);

  return (
    <section className="mx-auto max-w-5xl px-4 sm:px-6 py-8 md:py-12">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left Visual Anchor */}
        <div className="lg:col-span-5 flex">
          <div className="relative w-full min-h-[260px] lg:min-h-[460px] rounded-2xl border border-slate-200 overflow-hidden bg-slate-100">
            {!imageFailed ? (
              <img
                src={ENVELOPE_IMAGE_URL}
                alt="Envelope de papel algodão lacrado com selo de cera vermelho e ramo de pinheiro"
                referrerPolicy="no-referrer"
                onError={() => setImageFailed(true)}
                className="w-full h-full lg:h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-slate-100 via-slate-50 to-slate-200">
                <div className="w-16 h-16 rounded-full bg-[#B91C1C] text-white flex items-center justify-center mb-4">
                  <Gift className="w-7 h-7" />
                </div>
                <p className="font-serif text-xl font-semibold text-slate-900">{eventTitle}</p>
                <p className="text-sm text-slate-600 mt-1">Revelação individual e sigilosa</p>
              </div>
            )}
          </div>
        </div>

        {/* Right Interactive Card */}
        <div className="lg:col-span-7 flex">
          <div className="w-full bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 md:p-10 flex flex-col justify-between">
            <div>
              {/* Quiet unboxed metadata line */}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-slate-500 tabular-nums mb-3">
                <span>
                  {loadingStatus
                    ? 'Carregando informações...'
                    : `${status?.participantCount ?? 0} ${(status?.participantCount ?? 0) === 1 ? 'participante' : 'participantes'}`}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {drawReady
                    ? `${status?.revealedCount ?? 0} já ${(status?.revealedCount ?? 0) === 1 ? 'visualizou' : 'visualizaram'}`
                    : 'Aguardando sorteio'}
                </span>
                {status?.event.budget && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Sugestão: {status.event.budget}</span>
                  </>
                )}
                {status?.event.exchangeDate && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Data: {status.event.exchangeDate}</span>
                  </>
                )}
              </div>

              <h1 className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 text-balance">
                {eventTitle}
              </h1>

              {status?.event.notes && (
                <p className="mt-3 text-sm text-slate-600 leading-relaxed border-t border-slate-100 pt-3">
                  {status.event.notes}
                </p>
              )}
            </div>

            <div className="mt-8 pt-6 border-t border-slate-200">
              {loadingStatus || resolvingInvite ? (
                <div className="space-y-3 py-4">
                  <div className="h-4 w-48 bg-slate-100 rounded animate-pulse" />
                  <div className="h-12 w-full bg-slate-100 rounded-lg animate-pulse" />
                  <div className="h-11 w-40 bg-slate-100 rounded-lg animate-pulse" />
                </div>
              ) : !drawReady ? (
                <div className="py-2">
                  <div className="flex items-start gap-3 text-slate-700">
                    <Lock className="w-5 h-5 text-slate-500 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-base font-semibold text-slate-900">
                        O sorteio ainda está sendo preparado
                      </p>
                      <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                        {(status?.participantCount ?? 0) === 0
                          ? 'Nenhum participante foi cadastrado ainda. O organizador deve adicionar os nomes e gerar o sorteio na aba Admin.'
                          : `Já existem ${status?.participantCount} participantes cadastrados. Falta apenas o organizador clicar em "Sortear Amigo Secreto" na aba Admin.`}
                      </p>
                    </div>
                  </div>
                  <div className="mt-6 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={onGoToAdmin}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0F3D2E] hover:bg-[#0B2E22] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F3D2E]"
                    >
                      Abrir aba Admin
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void onRefreshStatus()}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      Atualizar
                    </button>
                  </div>
                </div>
              ) : (
                <AnimatePresence mode="wait">
                  {step === 'ENTER_NAME' && (
                    <motion.form
                      key="enter-name"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.18 }}
                      onSubmit={handleLookup}
                      className="space-y-4"
                    >
                      <div className="space-y-3.5">
                        <div>
                          <label
                            htmlFor="participant-name-input"
                            className="block text-sm font-semibold text-slate-900 mb-1.5"
                          >
                            Seu nome
                          </label>
                          <div className="relative">
                            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                              id="participant-name-input"
                              type="text"
                              autoComplete="off"
                              value={nameInput}
                              onChange={(e) => {
                                setNameInput(e.target.value);
                                if (error) setError(null);
                              }}
                              placeholder="Ex: Maria Silva"
                              className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 text-base focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
                            />
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor="participant-code-input"
                            className="block text-sm font-semibold text-slate-900 mb-1.5"
                          >
                            Código secreto individual
                          </label>
                          <div className="relative">
                            <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                              id="participant-code-input"
                              type="text"
                              autoComplete="off"
                              spellCheck={false}
                              maxLength={12}
                              value={codeInput}
                              onChange={(e) => {
                                setCodeInput(e.target.value.toUpperCase());
                                if (error) setError(null);
                              }}
                              placeholder="Ex: K7M9P2"
                              className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-slate-300 bg-white font-mono tracking-wider uppercase text-slate-900 placeholder:font-sans placeholder:tracking-normal placeholder:normal-case placeholder:text-slate-400 text-base focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
                            />
                          </div>
                          <p className="text-xs text-slate-500 mt-1">
                            Use o código de 6 caracteres enviado pelo organizador no privado.
                          </p>
                        </div>
                      </div>

                      {error && (
                        <div
                          role="alert"
                          className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800"
                        >
                          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                          <span>{error}</span>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                        <button
                          type="submit"
                          disabled={submitting}
                          className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-[#0F3D2E] hover:bg-[#0B2E22] disabled:opacity-60 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F3D2E]"
                        >
                          {submitting ? 'Verificando...' : 'Consultar sorteio'}
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      </div>
                    </motion.form>
                  )}

                  {step === 'CONFIRM_REVEAL' && lookupData && (
                    <motion.div
                      key="confirm-reveal"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.18 }}
                      className="space-y-5"
                    >
                      <div>
                        <p className="text-xs font-medium text-slate-500">
                          Participante localizado
                        </p>
                        <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-slate-900 mt-1">
                          Olá, {lookupData.participant.name}
                        </h2>
                        <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                          {lookupData.participant.alreadyRevealed
                            ? 'Você já abriu seu envelope anteriormente. Confirme abaixo se deseja visualizar o nome novamente.'
                            : 'Seu envelope está pronto e lacrado. Certifique-se de que ninguém está olhando a sua tela antes de abrir.'}
                        </p>
                      </div>

                      {error && (
                        <div
                          role="alert"
                          className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800"
                        >
                          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                          <span>{error}</span>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={handleReveal}
                          disabled={submitting}
                          className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B91C1C]"
                        >
                          <Gift className="w-4 h-4" />
                          {submitting ? 'Abrindo...' : 'Abrir meu envelope'}
                        </button>
                        <button
                          type="button"
                          onClick={handleReset}
                          className="px-4 py-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Não sou eu / Voltar
                        </button>
                      </div>
                    </motion.div>
                  )}

                  {step === 'REVEALED' && revealData && (
                    <motion.div
                      key="revealed"
                      initial={{ opacity: 0, scale: 0.98 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.98 }}
                      transition={{ duration: 0.22 }}
                      className="space-y-6"
                    >
                      <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-6 sm:p-8 text-center">
                        <p className="text-xs font-medium text-slate-500">
                          {revealData.giverName}, seu amigo secreto é
                        </p>
                        <p className="font-serif text-3xl sm:text-5xl font-semibold text-[#0F3D2E] mt-3 break-words">
                          {revealData.receiverName}
                        </p>
                        <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                          <Check className="w-3.5 h-3.5 text-[#0F3D2E]" />
                          <span>Resultado registrado com sigilo</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={handleReset}
                          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <EyeOff className="w-4 h-4" />
                          Ocultar e voltar
                        </button>
                        <span className="text-xs text-slate-500">
                          Guarde este nome em segredo.
                        </span>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
