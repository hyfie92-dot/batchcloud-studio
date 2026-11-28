import { useEffect, useState } from 'react';
import { CheckCircle2, RotateCcw, X, XCircle } from 'lucide-react';
import { DppSet } from '../types/batch';

interface DppQuizModalProps {
  dpp: DppSet | null;
  onClose: () => void;
  onSaveScore: (dppId: string, scorePercent: number) => void;
}

export function DppQuizModal({ dpp, onClose, onSaveScore }: DppQuizModalProps) {
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    setAnswers({});
    setSubmitted(false);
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
      <div className="w-full max-w-2xl rounded-xl bg-white dark:bg-[#131B2B] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Daily Practice Problems · {dpp.difficulty} · {total} Question{total === 1 ? '' : 's'}
            </div>
            <h2
              id="dpp-quiz-title"
              className="font-display text-base font-semibold text-slate-900 dark:text-white mt-0.5"
            >
              {dpp.title}
            </h2>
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

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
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

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2.5 bg-white dark:bg-[#131B2B]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Close
          </button>
          {!submitted && (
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
