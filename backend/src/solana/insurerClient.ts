import * as anchor from "@coral-xyz/anchor";
import { PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddress, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import idl from "../../../contracts/solana-insurer/target/idl/solana_insurer.json";

// Fixed addresses for the simple flow
const PROGRAM_ID = new PublicKey("8NWZxdtcPzyrHpHK298ZoSVHqwow7V4drHudfDKphUD2");
const USDC_MINT = new PublicKey("DNaoimyrMiczZpDdkVs9hfSaG9D31YnDtEmgnWqikCc2");
const VAULT = new PublicKey("6azwvhGwdTqc9Lf35vYTbr9mpkaCgvLPqB7T6faiMZUX");

const STATE_SEED = "state";
const USER_LIABILITY_SEED = "user_liability";

function getProgram() {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  return new anchor.Program(idl as anchor.Idl, provider);
}

// helper: derive PDAs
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

function toMicroUsdc(amount: number) {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("amount must be a positive number");
  }
  return BigInt(Math.round(amount * 1_000_000));
}

// Lock `usdAmount` USDC (accepts float, converts to 6dp)
export async function lockUsdc(usdAmount: number | string) {
  const program = getProgram();
  const provider = program.provider as anchor.AnchorProvider;
  const user = provider.wallet.publicKey;

  const statePda = getStatePda();
  const userLiabilityPda = getUserLiabilityPda(user);
  const userUsdcAta = await getAssociatedTokenAddress(USDC_MINT, user);
  const amountBase = toMicroUsdc(Number(usdAmount));

  const sig = await program.methods
    .mintLiability(new anchor.BN(amountBase.toString()))
    .accounts({
      state: statePda,
      user,
      userLiability: userLiabilityPda,
      userUsdcAccount: userUsdcAta,
      vault: VAULT,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .rpc();

  return sig;
}

// Unlock `usdAmount` USDC
export async function unlockUsdc(usdAmount: number | string) {
  const program = getProgram();
  const provider = program.provider as anchor.AnchorProvider;
  const user = provider.wallet.publicKey;

  const statePda = getStatePda();
  const userLiabilityPda = getUserLiabilityPda(user);
  const userUsdcAta = await getAssociatedTokenAddress(USDC_MINT, user);
  const amountBase = toMicroUsdc(Number(usdAmount));

  const sig = await program.methods
    .redeemLiability(new anchor.BN(amountBase.toString()))
    .accounts({
      state: statePda,
      user,
      userLiability: userLiabilityPda,
      userUsdcAccount: userUsdcAta,
      vault: VAULT,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .rpc();

  return sig;
}

// convenience aliases for routes
export const mintLiability = lockUsdc;
export const redeemLiability = unlockUsdc;
