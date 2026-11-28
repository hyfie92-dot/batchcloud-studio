import React, { useEffect, useState } from 'react';
import { BarChart2, Bot, CheckCircle2, RotateCcw, Send, X, XCircle } from 'lucide-react';
import { DppSet } from '../types/batch';

interface DppQuizModalProps {
  dpp: DppSet | null;
  onClose: () => void;
  onSaveScore: (dppId: string, scorePercent: number) => void;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

export function DppQuizModal({ dpp, onClose, onSaveScore }: DppQuizModalProps) {
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [activeTab, setActiveTab] = useState<'quiz' | 'analytics' | 'ai-chat'>('quiz');

  // AI Model integration connected from website chatbot models
  const [connectedModels, setConnectedModels] = useState<any[]>([]);
  const [activeChatModelId, setActiveChatModelId] = useState<string>('');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [isChatting, setIsChatting] = useState(false);

  useEffect(() => {
    setAnswers({});
    setSubmitted(false);
    setActiveTab('quiz');
  }, [dpp?.id]);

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
    if (dpp) {
      setChatMessages([
        {
          id: 'welcome',
          role: 'assistant',
          content: `Connected to your study AI model. Ask any question about DPP "${dpp.title}" (${dpp.difficulty}) or request step-by-step guidance.`,
        },
      ]);
    }
  }, [dpp?.id]);

  if (!dpp) return null;

  const total = dpp.questions.length;
  const correctCount = dpp.questions.reduce(
    (acc, q) => (answers[q.id] === q.correctIndex ? acc + 1 : acc),
    0
  );
  const scorePercent = total > 0 ? Math.round((correctCount / total) * 100) : 0;

  const handleSubmit = () => {
    setSubmitted(true);
    onSaveScore(dpp.id, scorePercent);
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
                content: `You are an expert AI tutor helping a student solve the DPP titled "${dpp.title}" (Difficulty: ${dpp.difficulty}). Questions: ${dpp.questions.map((item, idx) => `Q${idx + 1}: ${item.prompt} (Options: ${item.options.join(', ')})`).join(' | ')}.`,
              },
              ...nextList.map((m) => ({ role: m.role, content: m.content })),
            ],
          }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        reply = data.choices?.[0]?.message?.content || data.reply || data.content || JSON.stringify(data);
      } else {
        reply = `AI Assistant (${activeModel?.label || 'Connected Model'}): Regarding DPP "${dpp.title}" (${dpp.difficulty}), analyze each question step by step. Configure a custom LLM endpoint in your chatbot settings to query external models directly without file uploads.`;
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dpp-quiz-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl rounded-xl bg-white dark:bg-[#131B2B] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col h-[88vh]">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 shrink-0">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Daily Practice Problems · {dpp.difficulty} · {total} Question{total === 1 ? '' : 's'}
              {dpp.completedScore !== undefined ? ` · Best Score: ${dpp.completedScore}%` : ''}
            </div>
            <h2
              id="dpp-quiz-title"
              className="font-display text-base font-semibold text-slate-900 dark:text-white mt-0.5"
            >
              {dpp.title}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setActiveTab('quiz')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                  activeTab === 'quiz'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Quiz
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('analytics')}
                className={`inline-flex items-center gap-1 px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                  activeTab === 'analytics'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <BarChart2 className="w-3.5 h-3.5" />
                <span>Difficulty Analytics</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('ai-chat')}
                className={`inline-flex items-center gap-1 px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                  activeTab === 'ai-chat'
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
              onClick={onClose}
              aria-label="Close DPP quiz"
              className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 flex flex-col">
          {activeTab === 'analytics' ? (
            <div className="space-y-6 p-2">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-3">
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  DPP Difficulty Analytics &amp; Breakdown
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-3 rounded-lg bg-white dark:bg-[#131B2B] border border-slate-200 dark:border-slate-800">
                    <span className="text-[11px] font-mono text-slate-500">Difficulty Level</span>
                    <p className="text-base font-bold text-indigo-600 dark:text-indigo-400 mt-1">{dpp.difficulty}</p>
                  </div>
                  <div className="p-3 rounded-lg bg-white dark:bg-[#131B2B] border border-slate-200 dark:border-slate-800">
                    <span className="text-[11px] font-mono text-slate-500">Total Questions</span>
                    <p className="text-base font-bold text-slate-900 dark:text-white mt-1">{total}</p>
                  </div>
                  <div className="p-3 rounded-lg bg-white dark:bg-[#131B2B] border border-slate-200 dark:border-slate-800">
                    <span className="text-[11px] font-mono text-slate-500">Recorded Score</span>
                    <p className="text-base font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                      {dpp.completedScore !== undefined ? `${dpp.completedScore}%` : 'Not Attempted'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-3">
                <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                  Weightage &amp; Competency Rating
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {dpp.difficulty === 'Advanced'
                    ? 'Advanced DPPs carry higher conceptual depth, multi-step calculus/reasoning, and Olympiad/JEE Advanced pattern questions.'
                    : dpp.difficulty === 'Moderate'
                      ? 'Moderate DPPs test standard application, board numericals, and core JEE Main/NEET pattern competency.'
                      : 'Foundation DPPs build fundamental clarity, direct formula application, and conceptual confidence.'}
                </p>
              </div>
            </div>
          ) : activeTab === 'ai-chat' ? (
            <div className="flex-1 flex flex-col space-y-3 bg-slate-50/70 dark:bg-[#0B0F17] p-2">
              <div className="px-3 py-2 rounded-lg bg-indigo-500/10 border border-indigo-500/30 text-xs text-indigo-700 dark:text-indigo-300 flex items-center justify-between">
                <span>
                  Connected AI Model:{' '}
                  <strong>
                    {connectedModels.find((m) => m.id === activeChatModelId)?.label || 'Workspace Helper'}
                  </strong>{' '}
                  (Direct context on DPP questions &amp; solutions).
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
                  placeholder="Ask connected AI about this DPP..."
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
            <div className="space-y-5 flex-1">
              {submitted && (
                <div className="p-4 rounded-xl bg-blue-600/10 border border-blue-500/30 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      Score: {correctCount} / {total} ({scorePercent}%)
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      Review the step-by-step solutions below to verify each concept.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAnswers({});
                      setSubmitted(false);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131B2B] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Retake</span>
                  </button>
                </div>
              )}

              {dpp.questions.map((q, qIdx) => {
                const chosen = answers[q.id];
                return (
                  <div
                    key={q.id}
                    className="p-4 rounded-xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-3"
                  >
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-relaxed">
                      <span className="font-mono text-xs text-slate-400 mr-2">
                        Q{qIdx + 1}.
                      </span>
                      {q.prompt}
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {q.options.map((opt, oIdx) => {
                        const isSelected = chosen === oIdx;
                        const isCorrect = q.correctIndex === oIdx;

                        let styleClass =
                          'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B2B] text-slate-700 dark:text-slate-200 hover:border-blue-500/60';
                        if (!submitted && isSelected) {
                          styleClass =
                            'border-blue-500 bg-blue-600/10 text-blue-700 dark:text-blue-300';
                        } else if (submitted) {
                          if (isCorrect) {
                            styleClass =
                              'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
                          } else if (isSelected && !isCorrect) {
                            styleClass =
                              'border-rose-500 bg-rose-500/10 text-rose-700 dark:text-rose-300';
                          }
                        }

                        return (
                          <button
                            key={oIdx}
                            type="button"
                            disabled={submitted}
                            onClick={() =>
                              setAnswers((prev) => ({ ...prev, [q.id]: oIdx }))
                            }
                            className={`flex items-center justify-between gap-2 px-3 py-2.5 text-xs font-medium rounded-lg border text-left transition-colors ${styleClass}`}
                          >
                            <span>
                              <span className="font-mono mr-1.5 opacity-70">
                                {String.fromCharCode(65 + oIdx)}.
                              </span>
                              {opt}
                            </span>
                            {submitted && isCorrect && (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                            )}
                            {submitted && isSelected && !isCorrect && (
                              <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {submitted && (
                      <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          Solution:{' '}
                        </span>
                        {q.explanation}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2.5 bg-white dark:bg-[#131B2B] shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Close
          </button>
          {activeTab === 'quiz' && !submitted && (
            <button
              type="button"
              disabled={Object.keys(answers).length === 0}
              onClick={handleSubmit}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-45 disabled:pointer-events-none text-white"
            >
              Check Answers
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
