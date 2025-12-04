import { Router } from "express";
import {
  getNote,
  isNullifierSpent,
  markNoteSpent,
  spendNote,
} from "../store/notes";
import { redeemLiability } from "../solana/insurerClient";

const router = Router();

router.post("/", async (req, res) => {
  try {
    const { note_id, skip_solana, sol_sig } = req.body;
    if (!note_id) {
      return res.status(400).json({ error: "note_id required" });
    }

    const note = getNote(note_id);
    if (!note) return res.status(404).json({ error: "note not found" });
    if (note.spent) return res.status(400).json({ error: "note already spent" });
    if (isNullifierSpent(note.nullifier)) {
      return res.status(400).json({ error: "double spend" });
    }

    // burn liability on Solana
    let solSig = sol_sig;
    if (!skip_solana) {
      solSig = await redeemLiability(note.amount);
    }

    // mark spent
    markNoteSpent(note_id);
    spendNote(note.nullifier);

    res.json({ ok: true, redeemed: note.amount, solSig });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "redeem failed" });
  }
});

export default router;
