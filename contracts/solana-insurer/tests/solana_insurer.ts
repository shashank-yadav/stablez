import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { PublicKey, SystemProgram, Keypair } from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  createMint,
  createAccount,
  getOrCreateAssociatedTokenAccount,
  getAccount,
  mintTo,
} from "@solana/spl-token";
import { assert } from "chai";

// Adjust this path if your generated IDL lives somewhere else
import { SolanaInsurer } from "../target/types/solana_insurer";

describe("solana_insurer", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace
    .SolanaInsurer as Program<SolanaInsurer>;

  const wallet = provider.wallet as anchor.Wallet;
  const user = wallet.publicKey;

  let statePda: PublicKey;
  let stateBump: number;

  let usdcMint: PublicKey;
  let vault: PublicKey;

  let userUsdcAccount: PublicKey;
  let userLiabilityPda: PublicKey;
  let userLiabilityBump: number;

  const MINT_DECIMALS = 6;
  const INITIAL_USER_USDC = BigInt(1_000_000_000); // 1000 USDC (10^6 decimals)
  const LOCK_AMOUNT = new anchor.BN(200_000_000); // 200 USDC
  const REDEEM_AMOUNT = new anchor.BN(50_000_000); // 50 USDC

  it("Initializes state and vault", async () => {
    // Derive state PDA
    [statePda, stateBump] = PublicKey.findProgramAddressSync(
      [Buffer.from("state")],
      program.programId
    );

    // Create a USDC-like mint
    usdcMint = await createMint(
      provider.connection,
      wallet.payer,
      wallet.publicKey, // mint authority
      null,             // freeze authority
      MINT_DECIMALS
    );

    // Create vault token account owned by the state PDA
    // IMPORTANT: pass an explicit Keypair so it does NOT try to create an ATA
    const vaultKeypair = Keypair.generate();
    vault = await createAccount(
      provider.connection,
      wallet.payer,
      usdcMint,
      statePda,      // owner (PDA)
      vaultKeypair   // explicit account keypair (avoids TokenOwnerOffCurveError)
    );

    // Call initialize
    await program.methods
      .initialize()
      .accounts({
        state: statePda,
        payer: wallet.publicKey,
        usdcMint,
        vault,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    // Fetch state and check fields
    const stateAccount = await program.account.state.fetch(statePda);
    assert.strictEqual(stateAccount.usdcMint.toBase58(), usdcMint.toBase58());
    assert.strictEqual(stateAccount.vault.toBase58(), vault.toBase58());
    assert.strictEqual(stateAccount.totalLiabilities.toNumber(), 0);
    assert.strictEqual(stateAccount.bump, stateBump);
  });

  it("Initializes user liability", async () => {
    // Derive user liability PDA
    [userLiabilityPda, userLiabilityBump] =
      PublicKey.findProgramAddressSync(
        [Buffer.from("user_liability"), user.toBuffer()],
        program.programId
      );

    await program.methods
      .initializeUserLiability()
      .accounts({
        user,
        userLiability: userLiabilityPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    const userLiabilityAccount =
      await program.account.userLiability.fetch(userLiabilityPda);

    assert.strictEqual(
      userLiabilityAccount.user.toBase58(),
      user.toBase58()
    );
    assert.strictEqual(userLiabilityAccount.amount.toNumber(), 0);
  });

  it("Mints USDC to user and locks it (mint_liability)", async () => {
    // Create user's USDC token account (ATA)
    const userUsdcAta = await getOrCreateAssociatedTokenAccount(
      provider.connection,
      wallet.payer,
      usdcMint,
      user
    );
    userUsdcAccount = userUsdcAta.address;

    // Mint some USDC to the user
    await mintTo(
      provider.connection,
      wallet.payer,
      usdcMint,
      userUsdcAccount,
      wallet.publicKey,
      INITIAL_USER_USDC
    );

    // Sanity check starting balance
    let userTokenAccount = await getAccount(
      provider.connection,
      userUsdcAccount
    );
    assert.equal(userTokenAccount.amount, INITIAL_USER_USDC);

    // Call mint_liability to lock some USDC
    await program.methods
      .mintLiability(LOCK_AMOUNT)
      .accounts({
        state: statePda,
        user,
        userLiability: userLiabilityPda,
        userUsdcAccount,
        vault,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .rpc();

    // Check user liability updated
    const userLiabilityAccount =
      await program.account.userLiability.fetch(userLiabilityPda);
    assert.strictEqual(
      userLiabilityAccount.amount.toNumber(),
      LOCK_AMOUNT.toNumber()
    );

    // Check state total_liabilities updated
    const stateAccount = await program.account.state.fetch(statePda);
    assert.strictEqual(
      stateAccount.totalLiabilities.toNumber(),
      LOCK_AMOUNT.toNumber()
    );

    // Check token balances: user decreased, vault increased
    userTokenAccount = await getAccount(
      provider.connection,
      userUsdcAccount
    );
    const vaultTokenAccount = await getAccount(
      provider.connection,
      vault
    );

    assert.equal(
      userTokenAccount.amount,
      INITIAL_USER_USDC - BigInt(LOCK_AMOUNT.toNumber())
    );
    assert.equal(
      vaultTokenAccount.amount,
      BigInt(LOCK_AMOUNT.toNumber())
    );
  });

  it("Redeems a portion of locked USDC (redeem_liability)", async () => {
    // Call redeem_liability
    await program.methods
      .redeemLiability(REDEEM_AMOUNT)
      .accounts({
        state: statePda,
        user,
        userLiability: userLiabilityPda,
        userUsdcAccount,
        vault,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .rpc();

    // Check user liability decreased
    const userLiabilityAccount =
      await program.account.userLiability.fetch(userLiabilityPda);
    const expectedLiability =
      LOCK_AMOUNT.toNumber() - REDEEM_AMOUNT.toNumber();
    assert.strictEqual(
      userLiabilityAccount.amount.toNumber(),
      expectedLiability
    );

    // Check state total_liabilities decreased
    const stateAccount = await program.account.state.fetch(statePda);
    assert.strictEqual(
      stateAccount.totalLiabilities.toNumber(),
      expectedLiability
    );

    // Check balances: user increased by REDEEM_AMOUNT, vault decreased by REDEEM_AMOUNT
    const userTokenAccount = await getAccount(
      provider.connection,
      userUsdcAccount
    );
    const vaultTokenAccount = await getAccount(
      provider.connection,
      vault
    );

    const expectedUserBalance =
      INITIAL_USER_USDC -
      BigInt(LOCK_AMOUNT.toNumber()) +
      BigInt(REDEEM_AMOUNT.toNumber());
    const expectedVaultBalance =
      BigInt(LOCK_AMOUNT.toNumber() - REDEEM_AMOUNT.toNumber());

    assert.equal(userTokenAccount.amount, expectedUserBalance);
    assert.equal(vaultTokenAccount.amount, expectedVaultBalance);
  });

  it("Fails to redeem more than liability", async () => {
    const excessiveAmount = new anchor.BN(1_000_000_000); // 1000 USDC, > remaining liability

    let threw = false;
    try {
      await program.methods
        .redeemLiability(excessiveAmount)
        .accounts({
          state: statePda,
          user,
          userLiability: userLiabilityPda,
          userUsdcAccount,
          vault,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .rpc();
    } catch (e) {
      threw = true;
    }

    assert.isTrue(threw, "redeemLiability should fail for excessive amount");
  });
});
