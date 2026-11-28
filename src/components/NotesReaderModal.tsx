import React, { useEffect, useState } from 'react';
import { Bot, Copy, Download, Edit3, FileText, Highlighter, Send, X } from 'lucide-react';
import { NoteSheet } from '../types/batch';
import { triggerFileDownload } from '../utils/exporter';
import { resolveMediaEntry } from '../utils/mediaStore';

interface NotesReaderModalProps {
  note: NoteSheet | null;
  subjectName?: string;
  onClose: () => void;
  onNotify: (title: string, description?: string) => void;
}

interface AnnotationItem {
  id: string;
  text: string;
  color: string;
  createdAt: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

export function NotesReaderModal({
  note,
  subjectName,
  onClose,
  onNotify,
}: NotesReaderModalProps) {
  const [viewMode, setViewMode] = useState<'pdf' | 'summary' | 'ai-chat'>('pdf');
  const [isHighlightMode, setIsHighlightMode] = useState(false);
  const [annotations, setAnnotations] = useState<AnnotationItem[]>([]);
  const [newAnnotationText, setNewAnnotationText] = useState('');
  const [selectedHighlightColor, setSelectedHighlightColor] = useState<'yellow' | 'green' | 'blue' | 'pink'>('yellow');
  const [resolvedPdfUrl, setResolvedPdfUrl] = useState<string>('');

  // AI Model integration connected from website chatbot models
  const [connectedModels, setConnectedModels] = useState<any[]>([]);
  const [activeChatModelId, setActiveChatModelId] = useState<string>('');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [isChatting, setIsChatting] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadPdf() {
      if (!note?.url) {
        setResolvedPdfUrl('');
        return;
      }
      if (note.url.startsWith('idb-media://')) {
        const entry = await resolveMediaEntry(note.url);
        if (active && entry?.objectUrl) {
          setResolvedPdfUrl(entry.objectUrl);
        } else if (active) {
          setResolvedPdfUrl(note.url);
        }
      } else {
        setResolvedPdfUrl(note.url);
      }
    }
    loadPdf();
    return () => {
      active = false;
    };
  }, [note?.url]);

  useEffect(() => {
    try {
      const rawModels = localStorage.getItem('vidcloud_chatbot_models_v2');
      const rawActive = localStorage.getItem('vidcloud_chatbot_active_model_v2');
      if (rawModels) {
        const parsed = JSON.parse(rawModels);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setConnectedModels(parsed);
          setActiveChatModelId(rawActive || parsed[0].id);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (note) {
      setAnnotations([
        {
          id: 'ann-1',
          text: `Core concept: ${note.title} (${note.type})`,
          color: 'yellow',
          createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
      setChatMessages([
        {
          id: 'welcome',
          role: 'assistant',
          content: `Connected to your study AI model. Ask any question about "${note.title}" or request further explanation.`,
        },
      ]);
    }
  }, [note?.id]);

  if (!note) return null;

  const isPdfUrl =
    note.url &&
    (note.url.toLowerCase().endsWith('.pdf') ||
      note.url.startsWith('blob:') ||
      note.url.startsWith('idb-media://') ||
      note.type === 'DPP PDF' ||
      note.type === 'Solution PDF');

  const markdownText = [
    `# ${note.title}`,
    subjectName ? `Subject: ${subjectName} · ${note.type} · ${note.pages} pages` : `${note.type} · ${note.pages} pages`,
    '',
    '## Key Takeaways',
    ...note.summaryPoints.map((p) => `- ${p}`),
    '',
    '## Key Formulas & Rules',
    ...note.formulas.map((f) => `- ${f}`),
    '',
    '## Annotations & Highlights',
    ...annotations.map((a) => `- [${a.color}] ${a.text}`),
  ].join('\n');

  const handleDownload = () => {
    const slug = note.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'notes';
    triggerFileDownload(markdownText, `${slug}.md`, 'text/markdown;charset=utf-8');
    onNotify('Notes downloaded with annotations', `${slug}.md`);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(markdownText);
      onNotify('Copied study notes & annotations', note.title);
    } catch {
      onNotify('Clipboard unavailable', 'Use Download Notes to save locally.');
    }
  };

  const handleAddAnnotation = (e: React.FormEvent) => {
    e.preventDefault();
    const t = newAnnotationText.trim();
    if (!t) return;
    const item: AnnotationItem = {
      id: `ann-${Date.now()}`,
      text: t,
      color: selectedHighlightColor,
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    setAnnotations((prev) => [item, ...prev]);
    setNewAnnotationText('');
    onNotify('Highlight annotation saved', item.text);
  };

  const handleSendAiMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = chatInput.trim();
    if (!q || isChatting) return;

    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: 'user', content: q };
    const nextList = [...chatMessages, userMsg];
    setChatMessages(nextList);
    setChatInput('');
    setIsChatting(true);

    const activeModel = connectedModels.find((m) => m.id === activeChatModelId) || connectedModels[0];

    try {
      let reply = '';
      if (activeModel && activeModel.endpointUrl?.trim()) {
        const res = await fetch(activeModel.endpointUrl.trim(), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(activeModel.bearerToken ? { Authorization: `Bearer ${activeModel.bearerToken}` } : {}),
          },
          body: JSON.stringify({
            model: activeModel.modelName || undefined,
            messages: [
              {
                role: 'system',
                content: `You are an expert AI tutor helping a student study the note titled "${note.title}" in subject "${subjectName || 'General'}". Summary points: ${note.summaryPoints.join(' | ')}. Formulas: ${note.formulas.join(' | ')}.`,
              },
              ...nextList.map((m) => ({ role: m.role, content: m.content })),
            ],
          }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        reply = data.choices?.[0]?.message?.content || data.reply || data.content || JSON.stringify(data);
      } else {
        reply = `AI Assistant (${activeModel?.label || 'Connected Model'}): Regarding "${note.title}", ${note.summaryPoints[0] || 'review the core concepts above'}. To query a custom LLM endpoint without uploading files, configure your endpoint in the website's Study Chat settings.`;
      }

      setChatMessages((prev) => [...prev, { id: `a-${Date.now()}`, role: 'assistant', content: reply }]);
    } catch (err: any) {
      setChatMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: `AI Error: ${err.message || 'Could not reach connected AI model endpoint.'}`,
        },
      ]);
    } finally {
      setIsChatting(false);
    }
  };

  const colorBgMap: Record<string, string> = {
    yellow: 'bg-amber-200/40 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200 border-amber-400/50',
    green: 'bg-emerald-200/40 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-200 border-emerald-400/50',
    blue: 'bg-blue-200/40 text-blue-900 dark:bg-blue-500/20 dark:text-blue-200 border-blue-400/50',
    pink: 'bg-rose-200/40 text-rose-900 dark:bg-rose-500/20 dark:text-rose-200 border-rose-400/50',
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="notes-reader-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-5xl rounded-xl bg-white dark:bg-[#131B2B] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col h-[88vh]">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {subjectName ? `${subjectName} · ` : ''}
              {note.type} · {note.pages} pages · {annotations.length} annotation{annotations.length === 1 ? '' : 's'}
            </div>
            <h2
              id="notes-reader-title"
              className="font-display text-base font-semibold text-slate-900 dark:text-white mt-0.5 truncate"
            >
              {note.title}
            </h2>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
              {isPdfUrl && (
                <button
                  type="button"
                  onClick={() => setViewMode('pdf')}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                    viewMode === 'pdf'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  PDF Viewer
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewMode('summary')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                  viewMode === 'summary'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                AI Summary
              </button>
              <button
                type="button"
                onClick={() => setViewMode('ai-chat')}
                className={`inline-flex items-center gap-1 px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                  viewMode === 'ai-chat'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10'
                }`}
              >
                <Bot className="w-3.5 h-3.5" />
                <span>Ask Connected AI</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setIsHighlightMode((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                isHighlightMode
                  ? 'bg-amber-500 border-amber-600 text-white shadow-xs'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
              }`}
            >
              <Highlighter className="w-3.5 h-3.5" />
              <span>{isHighlightMode ? 'Highlight Mode ON' : 'Highlight Mode'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close notes reader"
              className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {isHighlightMode && (
          <div className="px-5 py-2.5 bg-amber-500/10 border-b border-amber-500/30 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                Annotation Marker:
              </span>
              {(['yellow', 'green', 'blue', 'pink'] as const).map((col) => (
                <button
                  key={col}
                  type="button"
                  onClick={() => setSelectedHighlightColor(col)}
                  aria-label={`Select ${col} highlight color`}
                  className={`w-5 h-5 rounded-full border-2 transition-transform ${
                    selectedHighlightColor === col ? 'scale-125 border-slate-900 dark:border-white' : 'border-transparent'
                  } ${
                    col === 'yellow'
                      ? 'bg-amber-300'
                      : col === 'green'
                        ? 'bg-emerald-300'
                        : col === 'blue'
                          ? 'bg-blue-300'
                          : 'bg-rose-300'
                  }`}
                />
              ))}
            </div>

            <form onSubmit={handleAddAnnotation} className="flex items-center gap-2 flex-1 max-w-md">
              <input
                type="text"
                value={newAnnotationText}
                onChange={(e) => setNewAnnotationText(e.target.value)}
                placeholder="Type note highlight or marker text..."
                className="flex-1 px-3 py-1 text-xs rounded-lg bg-white dark:bg-[#0B0F17] border border-amber-400/50 text-slate-900 dark:text-zinc-100"
              />
              <button
                type="submit"
                className="px-3 py-1 text-xs font-medium rounded-lg bg-amber-500 hover:bg-amber-600 text-white whitespace-nowrap"
              >
                Add Marker
              </button>
            </form>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-0 flex flex-col">
          {viewMode === 'pdf' && isPdfUrl ? (
            <div className="w-full h-full flex-1 bg-slate-900 flex flex-col">
              <iframe
                src={resolvedPdfUrl}
                title={note.title}
                className="w-full h-full flex-1 border-0"
              />
            </div>
          ) : viewMode === 'ai-chat' ? (
            <div className="flex-1 flex flex-col p-4 space-y-3 bg-slate-50/70 dark:bg-[#0B0F17]">
              <div className="px-3 py-2 rounded-lg bg-indigo-500/10 border border-indigo-500/30 text-xs text-indigo-700 dark:text-indigo-300 flex items-center justify-between">
                <span>
                  Using connected model:{' '}
                  <strong>
                    {connectedModels.find((m) => m.id === activeChatModelId)?.label || 'Workspace Helper'}
                  </strong>{' '}
                  (Zero upload needed — AI has direct context of this note).
                </span>
                {connectedModels.length > 1 && (
                  <select
                    value={activeChatModelId}
                    onChange={(e) => setActiveChatModelId(e.target.value)}
                    className="px-2 py-1 text-xs rounded bg-white dark:bg-zinc-800 border border-indigo-300 dark:border-zinc-700 text-slate-900 dark:text-white"
                  >
                    {connectedModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="flex-1 overflow-y-auto space-y-3 p-2">
                {chatMessages.map((msg) => {
                  const isUser = msg.role === 'user';
                  return (
                    <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                      <div
                        className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                          isUser
                            ? 'bg-indigo-600 text-white'
                            : 'bg-white dark:bg-[#171821] text-slate-800 dark:text-zinc-200 border border-slate-200 dark:border-zinc-800'
                        }`}
                      >
                        {msg.content}
                      </div>
                    </div>
                  );
                })}
              </div>

              <form onSubmit={handleSendAiMessage} className="flex items-center gap-2 pt-2 border-t border-slate-200 dark:border-zinc-800">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder={`Ask ${connectedModels.find((m) => m.id === activeChatModelId)?.label || 'AI'} about this note...`}
                  className="flex-1 px-3.5 py-2 text-xs rounded-xl bg-white dark:bg-[#12131C] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
                <button
                  type="submit"
                  disabled={isChatting || !chatInput.trim()}
                  className="px-4 py-2 text-xs font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-45 text-white inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <span>{isChatting ? 'Thinking...' : 'Send'}</span>
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          ) : (
            <div className="p-6 space-y-6 flex-1">
              {annotations.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <Edit3 className="w-4 h-4 text-amber-500" />
                    <span>Highlights &amp; Annotations ({annotations.length})</span>
                  </h3>
                  <div className="space-y-2">
                    {annotations.map((ann) => (
                      <div
                        key={ann.id}
                        className={`p-3 rounded-lg border text-xs leading-relaxed flex items-center justify-between gap-3 ${
                          colorBgMap[ann.color] || colorBgMap['yellow']
                        }`}
                      >
                        <span>{ann.text}</span>
                        <span className="text-[10px] font-mono opacity-60 shrink-0">
                          {ann.createdAt}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>Summary &amp; Core Concepts</span>
                </h3>
                <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300 leading-relaxed list-disc pl-5">
                  {note.summaryPoints.map((pt, idx) => (
                    <li key={idx}>{pt}</li>
                  ))}
                </ul>
              </div>

              {note.formulas.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    Key Formulas &amp; Relations
                  </h3>
                  <div className="space-y-2">
                    {note.formulas.map((f, idx) => (
                      <div
                        key={idx}
                        className="px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 font-mono text-xs text-blue-700 dark:text-blue-300"
                      >
                        {f}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50/70 dark:bg-[#0F1522] shrink-0">
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
            {note.url}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy Notes</span>
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download .md</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
