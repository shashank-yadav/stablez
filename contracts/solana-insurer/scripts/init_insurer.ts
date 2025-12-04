// scripts/init_insurer.ts
import * as anchor from "@coral-xyz/anchor";
import { Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import * as os from "os";
import * as path from "path";
import {
  createAccount,
  getOrCreateAssociatedTokenAccount,
  mintTo,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";

// adjust name if your IDL name differs
import idl from "../target/idl/solana_insurer.json";

// must match the deployed program id you are targeting
const PROGRAM_ID = new PublicKey("8NWZxdtcPzyrHpHK298ZoSVHqwow7V4drHudfDKphUD2");

// set your testnet USDC mint; override with env var if you prefer
const USDC_MINT = new PublicKey(
  process.env.USDC_MINT ?? "DNaoimyrMiczZpDdkVs9hfSaG9D31YnDtEmgnWqikCc2"
);

async function main() {
  // Set sane defaults if env vars are not provided
  if (!process.env.ANCHOR_PROVIDER_URL) {
    process.env.ANCHOR_PROVIDER_URL = "https://api.testnet.solana.com";
  }
  if (!process.env.ANCHOR_WALLET) {
    process.env.ANCHOR_WALLET = path.join(
      os.homedir(),
      ".config",
      "solana",
      "id.json"
    );
  }

  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const connection = provider.connection;
  const wallet = provider.wallet as anchor.Wallet;

  const program = new anchor.Program(idl as anchor.Idl, provider);

  console.log("Wallet:", wallet.publicKey.toBase58());

  // 1) Derive state PDA
  const [statePda, stateBump] = PublicKey.findProgramAddressSync(
    [Buffer.from("state")],
    PROGRAM_ID
  );
  console.log("State PDA:", statePda.toBase58(), "bump:", stateBump);

  // 2) Check if state already exists to avoid "account already in use"
  const accounts = program.account as any; // relax typing for script usage

  let vault: PublicKey;
  let stateExists = false;
  try {
    const state = await accounts.state.fetch(statePda);
    stateExists = true;
    vault = state.vault;
    console.log("State already initialized. Vault:", vault.toBase58());
  } catch (_) {
    stateExists = false;
  }

  if (!stateExists) {
    // create a dedicated token account (not ATA) owned by the state PDA
    const vaultKeypair = Keypair.generate();
    vault = await createAccount(
      connection,
      wallet.payer,
      USDC_MINT,
      statePda,
      vaultKeypair
    );
    console.log("Vault token account:", vault.toBase58());

    console.log("Calling initialize...");
    await program.methods
      .initialize()
      .accounts({
        state: statePda,
        payer: wallet.publicKey,
        usdcMint: USDC_MINT,
        vault,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
    console.log("Initialized insurer state");
  }

  // 4) Derive & init your UserLiability PDA
  const [userLiabilityPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("user_liability"), wallet.publicKey.toBuffer()],
    PROGRAM_ID
  );
  console.log("UserLiability PDA:", userLiabilityPda.toBase58());

  let userLiabilityExists = false;
  try {
    await accounts.userLiability.fetch(userLiabilityPda);
    userLiabilityExists = true;
    console.log("User liability already initialized.");
  } catch (_) {
    userLiabilityExists = false;
  }

  if (!userLiabilityExists) {
    console.log("Calling initializeUserLiability...");
    await program.methods
      .initializeUserLiability()
      .accounts({
        user: wallet.publicKey,
        userLiability: userLiabilityPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
    console.log("Initialized user liability");
  }

  // 5) (Optional) ensure you have some USDC in your ATA
  const userUsdcAta = await getOrCreateAssociatedTokenAccount(
    connection,
    wallet.payer,
    USDC_MINT,
    wallet.publicKey
  );
  console.log("User USDC ATA:", userUsdcAta.address.toBase58());

  if (Number(userUsdcAta.amount) === 0) {
    console.log("Minting 100 USDC to user for testing...");
    await mintTo(
      connection,
      wallet.payer,
      USDC_MINT,
      userUsdcAta.address,
      wallet.publicKey,
      100_000_000 // 100 USDC with 6 decimals
    );
  }

  console.log("Done.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
