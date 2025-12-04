import pkg from "@coral-xyz/anchor";
const { AnchorProvider, Wallet } = pkg;
import { Connection, Keypair } from "@solana/web3.js";

export function getProvider() {
  const connection = new Connection("http://127.0.0.1:8899", "confirmed");
  // dev wallet from local keypair
  const keypair = Keypair.generate(); // for hackathon, replace later with real key
  const wallet = new Wallet(keypair);
  return new AnchorProvider(connection, wallet, {});
}
