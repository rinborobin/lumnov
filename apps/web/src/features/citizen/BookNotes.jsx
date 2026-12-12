import { Note } from '../../components/Note.jsx';
import { nameEn, time } from '../../lib/format.js';

// The mover's new paper book, printed from the registry record at the new commune.
export function NewBookNote({ book, office }) {
  const number = <span className="mono">{book.residenceBookNo}</span>;
  if (book.status === 'READY') {
    return (
      <div className="book book--ready" role="status">
        <p className="book__title">Your residence book is ready</p>
        <p>
          Collect book {number} at the {office} commune office. Bring your ID card. This is your only visit.
        </p>
      </div>
    );
  }
  return (
    <div className="book">
      <p className="book__title">{book.status === 'DONE' ? 'Residence book collected' : 'Your residence book is being printed'}</p>
      <p>
        {book.status === 'DONE' ? (
          <>You collected book {number} on {time(book.doneAt)}.</>
        ) : (
          <>The {office} commune office prints book {number} from your new registry record.</>
        )}
      </p>
    </div>
  );
}

// The family's old book is the old commune's job, done without the mover.
export function OldBookNote({ book }) {
  const office = book.address?.commune.nameEn ?? 'old';
  const number = <span className="mono">{book.residenceBookNo}</span>;
  const text = {
    REMOVE_MEMBER: <>The {office} office removes you from your family’s book {number} when they next visit.</>,
    REISSUE_NEW_HEAD: book.newHead && (
      <>
        Your family collects a reissued book {number} with {nameEn(book.newHead)} as head at the {office} office.
      </>
    ),
    CANCEL_BOOK: <>Your old book {number} is no longer valid. Hand it in at the {office} office when convenient.</>,
  }[book.kind];
  return (
    <Note icon="home">
      {text} {book.status === 'DONE' ? 'Done.' : 'You don’t need to go back.'}
    </Note>
  );
}
