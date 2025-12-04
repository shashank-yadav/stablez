import { Router } from "express";
import { getNotesForAddress } from "../store/notes";

const router = Router();

router.get("/:zaddr", (req, res) => {
  const { zaddr } = req.params;

  const notes = getNotesForAddress(zaddr);
  const total = notes
    .filter(n => !n.spent)
    .reduce((acc, n) => acc + n.amount, 0);

  res.json({ zaddr, total, notes });
});

export default router;
