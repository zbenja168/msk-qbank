import { useState, useCallback, useMemo, useEffect } from 'react';
import { Question } from '../types/question';
import { ProgressData, AnswerRecord } from '../types/progress';
import { QuestionCard } from '../components/Question/QuestionCard';
import { useTimer } from '../hooks/useTimer';
import { lectureName } from '../components/SiteHeader';

// Shared by every course QBank (_shared/react/ReviewPage.tsx, copied in by
// sync_react.py). Missed / Bookmarked / Answered open on a list of the
// questions, grouped by lecture. Pick one to redo it on its own, or redo a
// whole lecture's worth, or all of them.

interface Props {
  questions: Question[];
  progress: ProgressData;
  onRecordAnswer: (questionId: string, record: AnswerRecord) => void;
  onToggleBookmark: (questionId: string) => void;
  onBack: () => void;
  initialMode?: ReviewMode;
}

export type ReviewMode = 'incorrect' | 'bookmarked' | 'completed';

const MODES: { key: ReviewMode; label: string; empty: string }[] = [
  { key: 'incorrect', label: 'Missed', empty: 'No missed questions. Anything you get wrong shows up here.' },
  { key: 'bookmarked', label: 'Bookmarked', empty: 'No bookmarked questions yet. Tap the bookmark on a question to save it here.' },
  { key: 'completed', label: 'All answered', empty: 'You haven’t answered any questions yet.' },
];

function pick(mode: ReviewMode, questions: Question[], progress: ProgressData) {
  if (mode === 'bookmarked') return questions.filter(q => progress.bookmarkedQuestions.includes(q.id));
  if (mode === 'completed') return questions.filter(q => progress.answers[q.id]);
  return questions.filter(q => progress.answers[q.id] && !progress.answers[q.id].isCorrect);
}

function ago(iso?: string) {
  if (!iso) return '';
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (!isFinite(s)) return '';
  if (s < 90) return 'just now';
  const m = s / 60, h = m / 60, d = h / 24;
  if (m < 60) return `${Math.round(m)} min ago`;
  if (h < 24) return `${Math.round(h)} h ago`;
  if (d < 2) return 'yesterday';
  if (d < 30) return `${Math.round(d)} days ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

const Chevron = ({ dir }: { dir: 'left' | 'right' }) => (
  <svg className="w-5 h-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={dir === 'left' ? 'M15 19l-7-7 7-7' : 'M9 5l7 7-7 7'} />
  </svg>
);

export function ReviewPage({ questions, progress, onRecordAnswer, onToggleBookmark, onBack, initialMode = 'incorrect' }: Props) {
  const [mode, setMode] = useState<ReviewMode>(initialMode);
  // The list is frozen when the mode changes, NOT recomputed on every render:
  // a missed question answered correctly stays put with a "Got it" badge
  // instead of vanishing from under the reader. Counts on the tabs stay live.
  const [listVersion, setListVersion] = useState(0);
  const list = useMemo(() => pick(mode, questions, progress),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [questions, mode, listVersion]);

  // Questions answered during this visit: id -> record from the redo.
  const [redone, setRedone] = useState<Record<string, AnswerRecord>>({});
  // Before the redo, so a row can still say what was picked the first time.
  const [before] = useState<Record<string, AnswerRecord>>(() => ({ ...progress.answers }));

  // Working queue: null = showing the list.
  const [queue, setQueue] = useState<Question[] | null>(null);
  const [idx, setIdx] = useState(0);
  const timer = useTimer();
  const current = queue?.[idx];
  // Time each redo from when it appears.
  useEffect(() => { if (current) timer.start(); }, [current, timer.start]);

  const handleAnswer = useCallback((choiceLabel: string) => {
    if (!current) return;
    const base = {
      selectedAnswer: choiceLabel,
      isCorrect: choiceLabel === current.correctAnswer,
      answeredAt: new Date().toISOString(),
      timeSpentMs: timer.elapsed(),
      // Some QBanks keep the lecture on each record; harmless elsewhere.
      topicId: current.topicId,
    };
    const record = base as unknown as AnswerRecord;
    onRecordAnswer(current.id, record);
    setRedone(r => ({ ...r, [current.id]: record }));
  }, [current, timer, onRecordAnswer]);

  const counts = useMemo(() => ({
    incorrect: pick('incorrect', questions, progress).length,
    bookmarked: pick('bookmarked', questions, progress).length,
    completed: pick('completed', questions, progress).length,
  }), [questions, progress]);

  // Lectures in course order (questions arrive in class order).
  const groups = useMemo(() => {
    const m = new Map<string, { id: string; name: string; qs: Question[] }>();
    for (const q of list) {
      let g = m.get(q.topicId);
      if (!g) { g = { id: q.topicId, name: lectureName(q.topicName) || q.topicName, qs: [] }; m.set(q.topicId, g); }
      g.qs.push(q);
    }
    return Array.from(m.values());
  }, [list]);

  const [lecture, setLecture] = useState<string>('all');
  const shown = lecture === 'all' ? groups : groups.filter(g => g.id === lecture);
  const shownQs = shown.flatMap(g => g.qs);

  // A missed question still counts as "to do" until it has been got right.
  const stillWrong = (q: Question) => !(redone[q.id]?.isCorrect);
  const fixedCount = list.filter(q => redone[q.id]?.isCorrect).length;

  // Come back to the same spot in the list after a redo.
  const [listY, setListY] = useState(0);
  useEffect(() => { if (!queue) window.scrollTo(0, listY); }, [queue, listY]);
  const start = (qs: Question[], at = 0) => {
    if (!qs.length) return;
    setListY(window.scrollY);
    setQueue(qs); setIdx(at);
    window.scrollTo(0, 0);
  };
  const toList = () => setQueue(null);
  const switchMode = (m: ReviewMode) => {
    setMode(m); setLecture('all'); setQueue(null); setListVersion(v => v + 1);
  };

  const modeInfo = MODES.find(m => m.key === mode)!;
  const todo = mode === 'incorrect' ? shownQs.filter(stillWrong) : shownQs;

  // ── Working through one or more questions ──
  if (queue && current) {
    return (
      <div className="min-h-screen bg-slate-900">
        <header className="bg-slate-800 border-b border-slate-700 sticky top-0 z-10">
          <div className="max-w-4xl mx-auto px-4 py-3 flex items-center gap-3">
            <button onClick={toList} className="flex items-center gap-1 text-sm text-slate-300 hover:text-slate-100 min-h-10 pr-2">
              <Chevron dir="left" />{modeInfo.label} list
            </button>
            <span className="ml-auto text-sm text-slate-400 truncate">
              {lectureName(current.topicName)}{queue.length > 1 ? ` · ${idx + 1} of ${queue.length}` : ''}
            </span>
          </div>
        </header>
        <main className="px-4 py-6">
          <QuestionCard
            key={current.id}
            question={current}
            index={idx}
            total={queue.length}
            isBookmarked={progress.bookmarkedQuestions.includes(current.id)}
            previousAnswer={undefined}
            onAnswer={handleAnswer}
            onNext={() => setIdx(i => Math.min(i + 1, queue.length - 1))}
            onPrevious={() => setIdx(i => Math.max(i - 1, 0))}
            onBookmark={() => onToggleBookmark(current.id)}
            hasPrevious={idx > 0}
            hasNext={idx < queue.length - 1}
            onEnd={toList}
          />
        </main>
      </div>
    );
  }

  // ── The list ──
  return (
    <div className="min-h-screen bg-slate-900">
      <header className="bg-slate-800 border-b border-slate-700 sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center gap-3 flex-wrap">
          <button onClick={onBack} className="text-slate-400 hover:text-slate-200 min-h-10" aria-label="Back to the QBank">
            <Chevron dir="left" />
          </button>
          <h1 className="text-lg font-bold text-slate-100">Review</h1>
          <div className="flex gap-1.5 ml-auto flex-wrap" role="tablist">
            {MODES.map(m => (
              <button key={m.key} role="tab" aria-selected={mode === m.key} onClick={() => switchMode(m.key)}
                className={`px-3 py-1.5 text-sm rounded-lg transition-colors ${
                  mode === m.key
                    ? (m.key === 'incorrect' ? 'bg-red-900/50 text-red-400 font-medium'
                      : m.key === 'bookmarked' ? 'bg-amber-900/50 text-amber-400 font-medium'
                      : 'bg-blue-900/50 text-blue-400 font-medium')
                    : 'text-slate-400 hover:bg-slate-700'}`}>
                {m.label} ({counts[m.key]})
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-6">
        {list.length === 0 ? (
          <div className="text-center py-16">
            <p className="text-slate-400 text-lg">{modeInfo.empty}</p>
            <button onClick={onBack} className="mt-4 px-6 py-2 rounded-lg bg-blue-600 text-white">Back to the QBank</button>
          </div>
        ) : (
          <>
            {/* Summary + bulk start */}
            <div className="bg-slate-800 rounded-xl border border-slate-700 p-4 sm:p-5 mb-5 flex items-center gap-4 flex-wrap">
              <div className="min-w-0">
                <div className="text-slate-100 font-semibold">
                  {list.length} {mode === 'incorrect' ? 'missed' : mode === 'bookmarked' ? 'bookmarked' : 'answered'} question{list.length === 1 ? '' : 's'}
                  <span className="text-slate-400 font-normal"> across {groups.length} lecture{groups.length === 1 ? '' : 's'}</span>
                </div>
                <div className="text-sm text-slate-400 mt-0.5">
                  {mode === 'incorrect' && fixedCount > 0
                    ? `${fixedCount} redone correctly so far · `
                    : ''}
                  Pick one to redo it, or redo a whole lecture.
                </div>
              </div>
              <div className="ml-auto flex items-center gap-2 flex-wrap">
                {groups.length > 1 && (
                  <select value={lecture} onChange={e => setLecture(e.target.value)} aria-label="Show lecture"
                    className="min-h-10 max-w-60 rounded-lg border border-slate-600 bg-slate-900 text-slate-200 text-sm px-2">
                    <option value="all">All lectures</option>
                    {groups.map(g => <option key={g.id} value={g.id}>{g.name} ({g.qs.length})</option>)}
                  </select>
                )}
                <button onClick={() => start(todo)} disabled={!todo.length}
                  className="min-h-10 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed">
                  Redo {lecture === 'all' ? 'all' : 'these'} ({todo.length})
                </button>
              </div>
            </div>

            {/* Lectures */}
            <div className="space-y-5">
              {shown.map(g => {
                const gTodo = mode === 'incorrect' ? g.qs.filter(stillWrong) : g.qs;
                return (
                  <section key={g.id} className="bg-slate-800 rounded-xl border border-slate-700 overflow-hidden">
                    <div className="flex items-center gap-3 px-4 sm:px-5 py-3 border-b border-slate-700">
                      <h2 className="font-semibold text-slate-100 text-sm sm:text-base min-w-0 truncate">{g.name}</h2>
                      <span className="text-xs text-slate-400 flex-shrink-0">{g.qs.length}</span>
                      {groups.length > 1 && gTodo.length > 1 && (
                        <button onClick={() => start(gTodo)}
                          className="ml-auto flex-shrink-0 text-sm text-blue-400 hover:text-blue-300 min-h-9 px-2">
                          Redo lecture ({gTodo.length})
                        </button>
                      )}
                    </div>
                    <ul>
                      {g.qs.map(q => {
                        const first = before[q.id];
                        const now = redone[q.id];
                        const shownRec = now ?? progress.answers[q.id];
                        const pickedFirst = first && q.choices.find(c => c.label === first.selectedAnswer);
                        return (
                          <li key={q.id} className="border-t border-slate-700 first:border-t-0">
                            <button onClick={() => start([q])}
                              className="w-full text-left px-4 sm:px-5 py-3.5 flex items-start gap-3 hover:bg-slate-700/40 transition-colors group">
                              <span className={`mt-0.5 w-6 h-6 rounded-full flex-shrink-0 grid place-items-center text-xs font-bold ${
                                !shownRec ? 'bg-slate-700 text-slate-400'
                                  : shownRec.isCorrect ? 'bg-green-900/50 text-green-400' : 'bg-red-900/50 text-red-400'}`}
                                aria-hidden="true">
                                {!shownRec ? '•' : shownRec.isCorrect ? '✓' : '✕'}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="text-sm text-slate-200 leading-snug line-clamp-2">{q.stem}</span>
                                <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-400">
                                  {now ? (
                                    <span className={now.isCorrect ? 'text-green-400 font-medium' : 'text-red-400 font-medium'}>
                                      {now.isCorrect ? 'Got it right just now' : 'Missed again'}
                                    </span>
                                  ) : null}
                                  {first && pickedFirst && !first.isCorrect && (
                                    <span className="min-w-0 truncate max-w-full">You picked {first.selectedAnswer}. {pickedFirst.text}</span>
                                  )}
                                  {first && <span>{ago(first.answeredAt)}</span>}
                                </span>
                              </span>
                              <span className="self-center text-slate-500 group-hover:text-slate-300 flex items-center gap-1 text-sm flex-shrink-0">
                                <span className="hidden sm:inline">Redo</span><Chevron dir="right" />
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
