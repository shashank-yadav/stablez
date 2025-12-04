import express from "express";
import cors from "cors";
import mintRouter from "./routes/mint";
import redeemRouter from "./routes/redeem";
import transferRouter from "./routes/transfer";
import walletRouter from "./routes/wallet"
import { scanIssuerMemos } from "./services/zcashScanner";

setInterval(() => {
  scanIssuerMemos().catch(console.error);
}, 2000);

const app = express();
// cors({
// origin: "http://localhost:3001",
// })
// MUST be before any routes
app.use(express.json());

// Optional: but recommended for debugging body parsing
app.use(express.urlencoded({ extended: true }));

// CORS here
app.use(cors());

app.use("/mint", mintRouter);
app.use("/redeem", redeemRouter);
app.use("/transfer", transferRouter);
app.use("/wallet", walletRouter);

app.get("/health", (_req, res) => res.send("ok"));


app.listen(3000, () => {
  console.log("Backend listening on http://localhost:3000");
});
