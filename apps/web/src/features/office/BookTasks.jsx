import { useState } from 'react';
import { ErrorNote } from '../../components/Note.jsx';
import { Pager } from '../../components/Pager.jsx';
import { Pill } from '../../components/StatusPill.jsx';
import { nameEn } from '../../lib/format.js';
import { BOOK_STATUS } from '../../lib/labels.js';
import { transfer } from '../../lib/transfer.js';
import { usePagination } from '../../lib/usePagination.js';

const PAGE_SIZE = 5;

// The paper side after a move: books this office prints, hands out, updates or cancels.
// Open work comes first (the server sorts it).
export function BookTasks({ tasks, error, officer, refresh }) {
  const [busy, setBusy] = useState(null);
  const [actionError, setActionError] = useState(null);
  const pages = usePagination(tasks, PAGE_SIZE);

  async function act(task, action) {
    setBusy(task.id);
    setActionError(null);
    try {
      await transfer.markBook(task.id, action, officer.id);
      await refresh();
    } catch (err) {
      setActionError(err);
    }
    setBusy(null);
  }

  return (
    <section className="books" aria-label="Residence books">
      <p className="hint">
        The registry is already updated. These are the paper books catching up; none of them needs the person who moved
        to come back.
      </p>
      <ErrorNote error={error ?? actionError} />
      {tasks?.length === 0 && <p className="hint books__empty">No residence books to handle in {officer.communeEn}.</p>}
      <ul className="books__list">
        {pages.items.map((t) => {
          const { title, sub, next } = describeTask(t);
          return (
            <li key={t.id} className={`book-task ${t.status === 'DONE' ? 'is-done' : ''}`}>
              <div className="book-task__text">
                <p className="book-task__title">{title}</p>
                <p className="hint">
                  Book <span className="mono">{t.residenceBookNo ?? 'none'}</span>, household{' '}
                  <span className="mono">{t.householdId}</span>. {sub}
                </p>
              </div>
              <Pill tone={BOOK_STATUS[t.status].tone}>{BOOK_STATUS[t.status].label}</Pill>
              {next && (
                <button
                  type="button"
                  className="button button--primary book-task__action"
                  disabled={busy === t.id}
                  onClick={() => act(t, next.action)}
                >
                  {next.label}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <Pager {...pages} label="Residence book pages" />
    </section>
  );
}

// What the task asks for, in words, and the next button (null when done).
// Printed books: To do → Mark printed → Ready → Mark collected. Hand updates: To do → Mark updated/cancelled.
function describeTask(t) {
  const who = nameEn(t.citizen);
  const place = t.address ? `${t.address.village.nameEn}, ${t.address.commune.nameEn}` : '';
  const printedNext =
    t.status === 'OPEN'
      ? { action: 'printed', label: 'Mark printed' }
      : t.status === 'READY'
        ? { action: 'done', label: 'Mark collected' }
        : null;
  const byHandNext = (label) => (t.status === 'OPEN' ? { action: 'done', label } : null);

  switch (t.kind) {
    case 'ISSUE_NEW':
      return { title: `New book for ${who}`, sub: `${place}. They collect it in one visit.`, next: printedNext };
    case 'REISSUE_NEW_HEAD':
      return {
        title: `Reissue the family book: ${nameEn(t.newHead)} is now head`,
        sub: `${who} moved out. The family collects the new book.`,
        next: printedNext,
      };
    case 'REMOVE_MEMBER':
      return { title: `Remove ${who} from the family book`, sub: 'When the family next brings the book.', next: byHandNext('Mark updated') };
    default: // CANCEL_BOOK
      return {
        title: 'Cancel the household book',
        sub: `${who} was the last member. When the book is handed in.`,
        next: byHandNext('Mark cancelled'),
      };
  }
}
