import { useCallback, useEffect, useState } from 'react';
import { Check, Share2 } from 'lucide-react';
import { AdminView } from './components/AdminView.tsx';
import { ParticipantView } from './components/ParticipantView.tsx';
import type { PublicStatusResponse } from './types.ts';

type ActiveTab = 'participant' | 'admin';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('participant');
  const [status, setStatus] = useState<PublicStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [copiedHeaderLink, setCopiedHeaderLink] = useState(false);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/public/status');
      if (res.ok) {
        const data = (await res.json()) as PublicStatusResponse;
        setStatus(data);
      }
    } catch {
      // Keep previous status if transient error occurs
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  const handleCopyHeaderLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopiedHeaderLink(true);
      setTimeout(() => setCopiedHeaderLink(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('participant')}
            className="font-serif text-lg sm:text-xl font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer text-left"
          >
            Amigo Secreto
          </button>

          {/* Zone 2: Concise single-line navigation links */}
          <nav aria-label="Navegação principal" className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => setActiveTab('participant')}
              className={`py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                activeTab === 'participant'
                  ? 'border-[#0F3D2E] text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Participante
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('admin')}
              className={`py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                activeTab === 'admin'
                  ? 'border-[#0F3D2E] text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Admin
            </button>
          </nav>

          {/* Zone 3: 1 primary utility action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyHeaderLink()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F3D2E] hover:bg-[#0B2E22] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedHeaderLink ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Link copiado</span>
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Copiar link</span>
                  <span className="sm:hidden">Link</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {activeTab === 'participant' ? (
          <ParticipantView
            status={status}
            loadingStatus={loadingStatus}
            onGoToAdmin={() => setActiveTab('admin')}
            onRefreshStatus={fetchStatus}
          />
        ) : (
          <AdminView
            token={adminToken}
            onSetToken={setAdminToken}
            onStatusChanged={fetchStatus}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white py-5">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>Amigo Secreto</span>
          <span>Sorteio fechado: ninguém tira a si mesmo nem repete destinatário.</span>
        </div>
      </footer>
    </div>
  );
}
