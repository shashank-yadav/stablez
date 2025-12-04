import * as anchor from "@coral-xyz/anchor";
import { PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddress, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import idl from "./solana_insurer_idl.json";

const PROGRAM_ID = new PublicKey(
  process.env.NEXT_PUBLIC_PROGRAM_ID ??
    "8NWZxdtcPzyrHpHK298ZoSVHqwow7V4drHudfDKphUD2"
);
const USDC_MINT = new PublicKey(
  process.env.NEXT_PUBLIC_USDC_MINT ??
    "DNaoimyrMiczZpDdkVs9hfSaG9D31YnDtEmgnWqikCc2"
);
const VAULT = new PublicKey(
  process.env.NEXT_PUBLIC_VAULT ??
    "6azwvhGwdTqc9Lf35vYTbr9mpkaCgvLPqB7T6faiMZUX"
);

const STATE_SEED = "state";
const USER_LIABILITY_SEED = "user_liability";

function getProgram(connection: anchor.web3.Connection, wallet: anchor.Wallet) {
  const provider = new anchor.AnchorProvider(connection, wallet, {
    commitment: "confirmed",
  });
  anchor.setProvider(provider);
  return new anchor.Program(idl as anchor.Idl, provider);
}

function getStatePda() {
  return PublicKey.findProgramAddressSync(
    [Buffer.from(STATE_SEED)],
    PROGRAM_ID
  )[0];
}

function getUserLiabilityPda(user: PublicKey) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from(USER_LIABILITY_SEED), user.toBuffer()],
    PROGRAM_ID
  )[0];
}

async function ensureLiabilityAccount(
  program: anchor.Program,
  user: PublicKey,
  userLiability: PublicKey
) {
  try {
    await (program.account as any).userLiability.fetch(userLiability);
    return;
  } catch (_) {
    // fall through and init
  }

  await program.methods
    .initializeUserLiability()
    .accounts({
      user,
      userLiability,
      systemProgram: anchor.web3.SystemProgram.programId,
    })
    .rpc();
}

async function ensureUserAta(connection: anchor.web3.Connection, user: PublicKey) {
  const ata = await getAssociatedTokenAddress(USDC_MINT, user);
  const info = await connection.getAccountInfo(ata);
  if (!info) {
    throw new Error(
      `User ATA for mint ${USDC_MINT.toBase58()} not found. Create it first and fund with USDC.`
    );
  }
  return ata;
}

function toMicro(amount: number) {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Amount must be > 0");
  }
  return BigInt(Math.round(amount * 1_000_000));
}

export async function mintLiabilityWithWallet(
  amount: number,
  connection: anchor.web3.Connection,
  wallet: anchor.Wallet
) {
  const program = getProgram(connection, wallet);
  const user = wallet.publicKey;
  const statePda = getStatePda();
  const userLiability = getUserLiabilityPda(user);
  const userAta = await ensureUserAta(connection, user);

  await ensureLiabilityAccount(program, user, userLiability);

  const amountBase = toMicro(amount);
  const sig = await program.methods
    .mintLiability(new anchor.BN(amountBase.toString()))
    .accounts({
      state: statePda,
      user,
      userLiability,
      userUsdcAccount: userAta,
      vault: VAULT,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .rpc();

  return { sig, userAta, statePda, userLiability };
}

export async function redeemLiabilityWithWallet(
  amount: number,
  connection: anchor.web3.Connection,
  wallet: anchor.Wallet
) {
  const program = getProgram(connection, wallet);
  const user = wallet.publicKey;
  const statePda = getStatePda();
  const userLiability = getUserLiabilityPda(user);
  const userAta = await ensureUserAta(connection, user);

  await ensureLiabilityAccount(program, user, userLiability);

  const amountBase = toMicro(amount);
  const sig = await program.methods
    .redeemLiability(new anchor.BN(amountBase.toString()))
    .accounts({
      state: statePda,
      user,
      userLiability,
      userUsdcAccount: userAta,
      vault: VAULT,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .rpc();

  return { sig, userAta, statePda, userLiability };
}
