import { Router } from "express";
import { sendShielded } from "../zcash/client";
import {
  getNote,
  markNoteSpent,
  spendNote,
  createNote,
  addNote
} from "../store/notes";

const router = Router();

// For now, we just transfer whole note from Alice → Bob
router.post("/", async (req, res) => {
  try {
    const { from_note_id, to_zaddr } = req.body;
    if (!from_note_id || !to_zaddr) {
      return res
        .status(400)
        .json({ error: "from_note_id and to_zaddr required" });
    }

    const oldNote = getNote(from_note_id);
    if (!oldNote) return res.status(404).json({ error: "note not found" });
    if (oldNote.spent) return res.status(400).json({ error: "note spent" });

    // mark old note spent in ledger
    markNoteSpent(from_note_id);
    // DO NOT call spendNote here; scanner will do it when it sees the memo
    // spendNote(oldNote.nullifier);

    // send spend memo to issuer (so scanner can process)
    await sendShielded("zs_issuer", {
    type: "zusd_spend",
    spent_nullifier: oldNote.nullifier,
    });

    // create + store new note
    const newNote = createNote(oldNote.amount, to_zaddr);
    addNote(newNote);

    // send note to Bob
    const txid = await sendShielded(to_zaddr, {
    type: "zusd_note",
    ...newNote
    });

    res.json({ txid, newNote });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "transfer failed" });
  }
});

export default router;
