import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, RotateCcw, Square } from 'lucide-react';
import type {
  ChatMessage,
  WorkingModeDefinition,
  WorkingModeId,
  WorkflowId,
} from '../types/becoming';
import { streamAdvisorReply } from '../lib/api';
import { SafeMarkdown } from './SafeMarkdown';

interface AdvisorViewProps {
  activeMode: WorkingModeId;
  availableModes: WorkingModeDefinition[];
  geminiConfigured: boolean;
  onChangeMode: (mode: WorkingModeId) => void;
}

const WORKFLOWS: { id: WorkflowId; label: string; description: string; starter: string }[] = [
  {
    id: 'general',
    label: 'Chat Umum',
    description: 'Diskusi langsung grounded dengan PERSONAL_CONTEXT, project aktif, dan progress log Anda.',
    starter: 'Berdasarkan project aktif dan progress terbaru saya, apa langkah paling realistis hari ini?',
  },
  {
    id: 'morning_briefing',
    label: 'Morning Briefing',
    description: 'Manual — Google Calendar belum terhubung (Tahap 2).',
    starter: 'Buat draft Morning Briefing manual berdasarkan project dan deadline saya. Tanyakan jadwal kuliah dan kapasitas saya hari ini.',
  },
  {
    id: 'decision_analysis',
    label: 'Analisis Keputusan',
    description: 'Fakta vs asumsi, alternatif, trade-off, dan langkah berikut.',
    starter: 'Bantu saya menganalisis prioritas minggu ini dengan memisahkan fakta, asumsi, dan trade-off.',
  },
  {
    id: 'code_review',
    label: 'Code Review',
    description: 'Evaluasi logika, edge case, dan penjelasan alasan perubahan.',
    starter: 'Saya ingin meminta review kode. Tanyakan dulu tujuan kodenya, lalu evaluasi tanpa langsung menulis ulang semuanya.',
  },
];

export function AdvisorView({
  activeMode,
  availableModes,
  geminiConfigured,
  onChangeMode,
}: AdvisorViewProps) {
  const [workflow, setWorkflow] = useState<WorkflowId>('general');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isStreaming]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const currentWorkflow = WORKFLOWS.find((w) => w.id === workflow) ?? WORKFLOWS[0];

  const handleSend = async (promptOverride?: string) => {
    const text = (promptOverride ?? input).trim();
    if (!text || isStreaming) return;

    setError(null);
    setInput('');

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: text,
      timestamp: new Date().toISOString(),
    };

    const assistantId = crypto.randomUUID();
    const assistantPlaceholder: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      timestamp: new Date().toISOString(),
    };

    const historyForRequest = [...messages, userMsg].map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);
    setIsStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await streamAdvisorReply({
        messages: historyForRequest,
        mode: activeMode,
        workflow,
        signal: controller.signal,
        onMeta: (meta) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, meta } : m))
          );
        },
        onDelta: (delta) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, content: m.content + delta } : m
            )
          );
        },
      });
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        setMessages((prev) =>
          prev.filter((m) => !(m.id === assistantId && m.content.trim().length === 0))
        );
      } else {
        setError(err instanceof Error ? err.message : 'Gagal menghubungi Gemini.');
        setMessages((prev) =>
          prev.filter((m) => !(m.id === assistantId && m.content.trim().length === 0))
        );
      }
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-2xl border border-line bg-surface p-1">
          {WORKFLOWS.map((wf) => (
            <button
              key={wf.id}
              type="button"
              onClick={() => setWorkflow(wf.id)}
              className={`whitespace-nowrap shrink-0 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                wf.id === workflow
                  ? 'bg-accent text-white'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {wf.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5">
          <select
            aria-label="Working mode"
            value={activeMode}
            onChange={(e) => onChangeMode(e.target.value as WorkingModeId)}
            className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-ink"
          >
            {availableModes.map((mode) => (
              <option key={mode.id} value={mode.id}>
                {mode.label}
              </option>
            ))}
          </select>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                abortRef.current?.abort();
                setMessages([]);
                setError(null);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-ink-muted hover:text-ink cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset
            </button>
          )}
        </div>
      </div>

      <p className="text-xs text-ink-muted">{currentWorkflow.description}</p>

      {!geminiConfigured && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-800">
          GEMINI_API_KEY belum aktif di Settings &gt; Secrets.
        </div>
      )}

      <div className="min-h-[340px] rounded-2xl border border-line bg-surface">
        {messages.length === 0 ? (
          <div className="space-y-5 p-6">
            <p className="max-w-xl text-sm text-ink-secondary">
              Pesan dikirim ke backend Gemini dengan konteks pribadi yang aktif serta data project dan progress log yang benar-benar tersimpan.
            </p>
            <button
              type="button"
              onClick={() => void handleSend(currentWorkflow.starter)}
              className="rounded-2xl border border-line bg-canvas px-4 py-3 text-left text-xs leading-relaxed text-ink-secondary transition-colors hover:border-line-strong hover:text-ink cursor-pointer"
            >
              <span className="block font-medium text-[#3647A8]">Mulai: {currentWorkflow.label}</span>
              <span className="mt-1 block">{currentWorkflow.starter}</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-line">
            {messages.map((msg) => (
              <article
                key={msg.id}
                className={`px-6 py-4 ${msg.role === 'user' ? 'bg-canvas/40' : 'bg-surface'}`}
              >
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                  <span className="font-medium text-ink">
                    {msg.role === 'user' ? 'Anda' : 'BECOMING AI'}
                  </span>
                  {msg.role === 'assistant' && msg.meta && (
                    <span>{msg.meta.includedSections.join(', ')}</span>
                  )}
                </div>
                {msg.role === 'user' ? (
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink">{msg.content}</p>
                ) : msg.content ? (
                  <SafeMarkdown content={msg.content} />
                ) : (
                  <p className="text-xs text-ink-muted">Memproses dengan konteks server...</p>
                )}
              </article>
            ))}
            <div ref={endRef} />
          </div>
        )}
      </div>

      {error && (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50/90 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSend();
        }}
        className="rounded-2xl border border-line bg-surface p-3"
      >
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          rows={3}
          placeholder="Tanyakan jadwal, prioritas, keputusan, atau review kode..."
          className="w-full resize-none bg-transparent px-2 py-1 text-sm text-ink placeholder:text-ink-muted focus:outline-none"
        />
        <div className="mt-2 flex items-center justify-between border-t border-line pt-2.5">
          <span className="text-xs text-ink-muted">Enter untuk kirim · Shift+Enter baris baru</span>
          {isStreaming ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-canvas px-3.5 py-2 text-xs text-ink cursor-pointer"
            >
              <Square className="h-3 w-3" aria-hidden="true" />
              Stop
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              Kirim
              <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
