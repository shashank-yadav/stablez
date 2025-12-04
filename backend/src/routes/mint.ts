import { Router } from "express";
import { sendShielded } from "../zcash/client";
import { mintLiability } from "../solana/insurerClient";
import { addNote, createNote } from "../store/notes";

const router = Router();

router.post("/", async (req, res) => {
  try {
    const { zaddr, usd_amount, skip_solana, sol_sig } = req.body;
    const amountNum = Number(usd_amount);
    if (!zaddr || !Number.isFinite(amountNum) || amountNum <= 0) {
      return res
        .status(400)
        .json({ error: "zaddr and positive numeric usd_amount required" });
    }

    let solSig = sol_sig;
    if (!skip_solana) {
      solSig = await mintLiability(amountNum);
    }

    const note = createNote(amountNum, zaddr);
    addNote(note);

    const txid = await sendShielded(zaddr, note);
    res.json({ txid, solSig, note });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "mint failed" });
  }
});

export default router;
