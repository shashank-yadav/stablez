const anchor = require("@coral-xyz/anchor");
const { PublicKey } = anchor.web3;

const PROGRAM_ID = new PublicKey("8NWZxdtcPzyrHpHK298ZoSVHqwow7V4drHudfDKphUD2");

const [statePda] = PublicKey.findProgramAddressSync(
  [Buffer.from("state")],
  PROGRAM_ID
);

console.log("STATE PDA:", statePda.toBase58());