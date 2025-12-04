import * as anchor from "@coral-xyz/anchor";
import { Connection, PublicKey } from "@solana/web3.js";
import { getAccount, getMint } from "@solana/spl-token";
import idl from "../target/idl/solana_insurer.json";
import * as os from "os";
import * as path from "path";

// Fixed addresses for the simple flow
const RPC_URL = "https://api.testnet.solana.com";
const PROGRAM_ID = new PublicKey("8NWZxdtcPzyrHpHK298ZoSVHqwow7V4drHudfDKphUD2");
const USDC_MINT = new PublicKey("DNaoimyrMiczZpDdkVs9hfSaG9D31YnDtEmgnWqikCc2");
const VAULT = new PublicKey("6azwvhGwdTqc9Lf35vYTbr9mpkaCgvLPqB7T6faiMZUX");

async function main() {
  // Set defaults if env not provided
  if (!process.env.ANCHOR_PROVIDER_URL) {
    process.env.ANCHOR_PROVIDER_URL = RPC_URL;
  }
  if (!process.env.ANCHOR_WALLET) {
    process.env.ANCHOR_WALLET = path.join(
      os.homedir(),
      ".config",
      "solana",
      "id.json"
    );
  }

  const connection = new Connection(RPC_URL, "confirmed");
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  // derive user ATA for this wallet + mint
  const user = provider.wallet.publicKey;
  const userAta = await anchor.utils.token.associatedAddress({
    mint: USDC_MINT,
    owner: user,
  });

  console.log("RPC:", RPC_URL);
  console.log("User:", user.toBase58());
  console.log("User ATA:", userAta.toBase58());
  console.log("Vault:", VAULT.toBase58());

  const mintInfo = await getMint(connection, USDC_MINT);
  const decimals = mintInfo.decimals;

  const userAcc = await getAccount(connection, userAta);
  const vaultAcc = await getAccount(connection, VAULT);

  console.log("User ATA:");
  console.log("  mint:", userAcc.mint.toBase58());
  console.log("  owner:", userAcc.owner.toBase58());
  console.log("  raw amount:", userAcc.amount.toString());
  console.log("  amount:", Number(userAcc.amount) / 10 ** decimals);

  console.log("Vault:");
  console.log("  mint:", vaultAcc.mint.toBase58());
  console.log("  owner:", vaultAcc.owner.toBase58());
  console.log("  raw amount:", vaultAcc.amount.toString());
  console.log("  amount:", Number(vaultAcc.amount) / 10 ** decimals);
}

main().catch((e) => {
  console.error("check_balances error:", e);
  process.exit(1);
});
