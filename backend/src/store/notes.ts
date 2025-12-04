// backend/src/store/notes.ts
export type Note = {
  note_id: string;
  amount: number;
  nullifier: string;
  commitment: string;
  spent: boolean;
  zaddr: string; // <-- ADD THIS!
};

const notes = new Map<string, Note>();
const spentNullifiers = new Set<string>();

export function addNote(note: Note) {
  notes.set(note.note_id, note);
}

export function spendNote(nullifier: string) {
  spentNullifiers.add(nullifier);
}

export function isNullifierSpent(nullifier: string) {
  return spentNullifiers.has(nullifier);
}

export function getNote(noteId: string) {
  return notes.get(noteId);
}

export function markNoteSpent(noteId: string) {
  const n = notes.get(noteId);
  if (n) {
    n.spent = true;
    notes.set(noteId, n);
  }
}

export function createNote(amount: number, to_zaddr: string): Note {
  return {
    note_id: "N" + Math.random().toString(36).slice(2),
    amount,
    nullifier: "NF" + Math.random().toString(36).slice(2),
    commitment: "C" + Math.random().toString(36).slice(2),
    spent: false,
    zaddr: to_zaddr,
  };
}

export function getNotesForAddress(zaddr: string) {
  const result: Note[] = [];

  for (const note of notes.values()) {
    if (note.zaddr === zaddr) {
      result.push(note);
    }
  }

  return result;
}

