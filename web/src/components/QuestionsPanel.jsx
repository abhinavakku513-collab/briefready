import CopyButton from './CopyButton.jsx';
import SourceTag from './SourceTag.jsx';
import { changeQuestion, includedQuestions, isAddedByYou, toEdits, toggleQuestion } from '../lib/briefEdits.js';
import { buildQuestionsText } from '../../../lib/brief.js';

function Question({ question, onEdit }) {
  const { id, rank, text, include } = question;
  const edited = isAddedByYou(question);
  const fieldId = `question-${id}`;

  return (
    <li className="flex items-start gap-3">
      <input
        type="checkbox"
        checked={include}
        onChange={() => onEdit((d) => toggleQuestion(d, id))}
        aria-label={`Include question ${rank}`}
        className="mt-3 size-5 shrink-0 accent-slate-900"
      />
      <span aria-hidden="true" className="mt-2.5 w-5 shrink-0 text-right tabular-nums text-slate-700">
        {rank}.
      </span>
      <div className="min-w-0 flex-1">
        {/* A textarea rather than a one-line input, because most questions are longer than one line. */}
        <textarea
          id={fieldId}
          rows={2}
          value={text}
          onChange={(e) => onEdit((d) => changeQuestion(d, id, e.target.value))}
          aria-label={`Question ${rank}`}
          aria-describedby={edited ? `${fieldId}-tag` : undefined}
          className={`block field-sizing-content min-h-11 w-full resize-y rounded-lg border border-slate-300 p-2 ${
            include ? 'bg-white text-slate-900' : 'bg-slate-50 text-slate-700'
          }`}
        />
        {edited && (
          <div className="mt-1">
            <SourceTag id={`${fieldId}-tag`} addedByYou />
          </div>
        )}
      </div>
    </li>
  );
}

function Group({ id, title, questions, onEdit }) {
  if (questions.length === 0) return null;
  return (
    <div className="mt-5 print:hidden">
      <h3 id={id} className="text-base font-semibold text-slate-900">
        {title}
      </h3>
      <ul aria-labelledby={id} className="mt-2 space-y-3">
        {questions.map((q) => (
          <Question key={q.id} question={q} onEdit={onEdit} />
        ))}
      </ul>
    </div>
  );
}

/**
 * Step 4: ranked questions for the client. `draft` lives in App; `onEdit` takes a function from draft to draft.
 * @param {{draft: object, onEdit: (fn: (draft: object) => object) => void}} props
 */
export default function QuestionsPanel({ draft, onEdit }) {
  const { questions } = draft;
  const included = includedQuestions(draft);

  return (
    <section
      aria-labelledby="questions-heading"
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm print:border-0 print:p-0 print:shadow-none"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="questions-heading" className="text-lg font-semibold text-slate-900">
          <span className="print:hidden">Step 4 · </span>Questions for the client
        </h2>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <CopyButton
            getText={() => buildQuestionsText(toEdits(draft).questions)}
            disabled={included.length === 0}
            className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-500"
          >
            Copy questions
          </CopyButton>
        </div>
      </div>

      <p className="mt-1 text-sm text-slate-700 print:hidden">
        {questions.length === 0
          ? 'No open questions: every checklist item is confirmed.'
          : `${included.length} of ${questions.length} questions ticked. Ticked questions go into the brief and the copied message.`}
      </p>

      <Group id="send-first-heading" title="Send first" questions={questions.filter((q) => q.sendFirst)} onEdit={onEdit} />
      <Group id="also-ask-heading" title="Also ask" questions={questions.filter((q) => !q.sendFirst)} onEdit={onEdit} />

      {/* Print only: the ticked questions, numbered as in the copied brief. */}
      <div className="hidden print:block">
        {included.length === 0 ? (
          <p className="mt-2">None</p>
        ) : (
          <ol className="mt-2 list-decimal space-y-1 pl-6">
            {included.map((q) => (
              <li key={q.id} className="break-inside-avoid break-words">
                {q.text} {isAddedByYou(q) && <SourceTag addedByYou />}
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
