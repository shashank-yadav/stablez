import axios from "axios";
import {
  markNoteSpent,
  isNullifierSpent,
  spendNote,
} from "../store/notes";

const ISSUER_ZADDR = "zs_issuer";  // our fake issuer address

const processedNullifiers = new Set<string>();

export async function scanIssuerMemos() {
  const resp = await axios.get(`http://127.0.0.1:9999/memos/${ISSUER_ZADDR}`);
  const memos = resp.data;

  for (const m of memos) {
    try {
      const data = JSON.parse(m.memo);
      if (data.type === "zusd_spend") {
        const nf = data.spent_nullifier;
        if (processedNullifiers.has(nf)) continue;   // 👈 already logged

        processedNullifiers.add(nf);

        console.log("[scanner] raw memo:", m.memo);
        console.log("[scanner] spend memo detected:", nf);

        if (!isNullifierSpent(nf)) {
          spendNote(nf);
          console.log("Issuer processed spend:", nf);
        }
      }
    } catch (_) {}
  }
}


