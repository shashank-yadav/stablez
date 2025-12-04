import {
  Connection,
  Keypair,
  PublicKey,
  SYSVAR_RENT_PUBKEY,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  DataV2,
  getCreateMetadataAccountV3InstructionDataSerializer,
  getUpdateMetadataAccountV2InstructionDataSerializer,
} from "@metaplex-foundation/mpl-token-metadata";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

// --- EDIT THESE FOR YOUR TOKEN ---
const RPC_URL = "https://api.testnet.solana.com";
const MINT = new PublicKey("DNaoimyrMiczZpDdkVs9hfSaG9D31YnDtEmgnWqikCc2");
const NAME = "Mock USD";
const SYMBOL = "mUSD";
const URI = "https://api.jsonbin.io/v3/qs/69249bf7d0ea881f40fd813e"; // hosted JSON with name/symbol/image/description
// ---------------------------------

const TOKEN_METADATA_PROGRAM_ID = new PublicKey(
  "metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s"
);

function loadKeypair(): Keypair {
  const kpPath =
    process.env.MINT_AUTHORITY ??
    path.join(os.homedir(), ".config", "solana", "id.json");
  const raw = JSON.parse(fs.readFileSync(kpPath, "utf8"));
  const secret = Uint8Array.from(raw);
  return Keypair.fromSecretKey(secret);
}

async function main() {
  const payer = loadKeypair();
  const connection = new Connection(RPC_URL, "confirmed");

  const [metadataPda] = PublicKey.findProgramAddressSync(
    [
      Buffer.from("metadata"),
      TOKEN_METADATA_PROGRAM_ID.toBuffer(),
      MINT.toBuffer(),
    ],
    TOKEN_METADATA_PROGRAM_ID
  );

  const data: DataV2 = {
    name: NAME,
    symbol: SYMBOL,
    uri: URI,
    sellerFeeBasisPoints: 0,
    creators: null,
    collection: null,
    uses: null,
  };

  const ixes = [];
  const info = await connection.getAccountInfo(metadataPda);
  if (info) {
    // update existing metadata
    const dataBuf = getUpdateMetadataAccountV2InstructionDataSerializer().serialize(
      {
        updateMetadataAccountArgsV2: {
          data,
          updateAuthority: payer.publicKey,
          primarySaleHappened: null,
          isMutable: null,
        },
      }
    );
    ixes.push(
      new TransactionInstruction({
        programId: TOKEN_METADATA_PROGRAM_ID,
        keys: [
          { pubkey: metadataPda, isSigner: false, isWritable: true },
          { pubkey: payer.publicKey, isSigner: true, isWritable: false }, // update authority
        ],
        data: dataBuf,
      })
    );
    console.log("Metadata account exists. Updating...");
  } else {
    // create new metadata account
    const dataBuf = getCreateMetadataAccountV3InstructionDataSerializer().serialize(
      {
        data,
        isMutable: true,
        collectionDetails: null,
      }
    );
    ixes.push(
      new TransactionInstruction({
        programId: TOKEN_METADATA_PROGRAM_ID,
        keys: [
          { pubkey: metadataPda, isSigner: false, isWritable: true },
          { pubkey: MINT, isSigner: false, isWritable: false },
          { pubkey: payer.publicKey, isSigner: true, isWritable: false }, // mint authority
          { pubkey: payer.publicKey, isSigner: true, isWritable: true }, // payer
          { pubkey: payer.publicKey, isSigner: true, isWritable: false }, // update authority
          { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
          { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
        ],
        data: dataBuf,
      })
    );
    console.log("Metadata account not found. Creating...");
  }

  const tx = new Transaction().add(...ixes);
  tx.feePayer = payer.publicKey;
  const { blockhash, lastValidBlockHeight } =
    await connection.getLatestBlockhash("confirmed");
  tx.recentBlockhash = blockhash;
  tx.lastValidBlockHeight = lastValidBlockHeight;
  tx.sign(payer);

  const sig = await connection.sendRawTransaction(tx.serialize(), {
    skipPreflight: false,
  });
  console.log("Submitted:", sig);
  await connection.confirmTransaction(
    { signature: sig, blockhash, lastValidBlockHeight },
    "confirmed"
  );
  console.log("Confirmed.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
