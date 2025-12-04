<div align="center">
  <img src="frontend/public/stablez_logo.png" alt="Stablez" width="96" height="96" />
  <h1>Stablez: Private USD on Zcash backed by Solana liquidity</h1>
  <p>
    <a href="https://solana.com"><img src="https://img.shields.io/badge/Solana-testnet-7c3aed" alt="Solana testnet" /></a>
    <a href="https://github.com/coral-xyz/anchor"><img src="https://img.shields.io/badge/Built_with-Anchor-2563eb" alt="Anchor" /></a>
    <a href="https://zcash.github.io/"><img src="https://img.shields.io/badge/Zcash-privacy-f97316" alt="Zcash" /></a>
    <img src="https://img.shields.io/badge/Zcash_mode-local_light_client_optional-9ca3af" alt="Zcash mode" />
  </p>
</div>

Stablecoins dominate settlement across exchanges, DeFi applications and cross-border transactions. They provide the economic unit users understand, but they do not provide privacy. Every balance, counterparty and transfer pattern is public. This creates exposure for individuals, institutions and automated systems.

Zcash offers strong privacy guarantees but lacks a stable reference asset. Solana offers liquidity and speed but every detail of a transaction is visible. Stablez connects the advantages of both. USD liquidity is locked on Solana. A private USD claim is issued on Zcash. Transfers occur privately while remaining fully backed and redeemable. This combination creates a practical system for private peer-to-peer payments, treasury operations and institutional settlement.

---

## **System Overview**

Stablez spans three environments. Each part exists because it solves a specific design requirement.

### **Solana Layer**

Solana provides a transparent and high-liquidity base asset.

* A program vault holds USD.
* A state PDA defines configuration and program authority.
* A liability PDA records each user’s locked balance.

**Reason**: The system needs a fast, liquid, well-integrated chain to hold real USD liquidity. Solana is the most suitable environment for this role because of its throughput, low cost and existing stablecoin circulation.

### **Zcash Layer**

Users receive private zUSD notes representing their claim. These notes move between shielded addresses or through encrypted off-chain exchange.

**Reason**: Settlement requires confidentiality. Zcash provides a mature privacy pool that hides counterparties, amounts and transfer history while remaining verifiable.

### **Backend Layer**

The backend issues notes, checks spent status and verifies redemption requests. It can operate without Zcash by using mock mode or connect to a real light client.

**Reason**: The system requires an environment that can coordinate issuance, validation and spent-state tracking without weakening privacy. Zcash shielded pools do not expose this metadata, so the backend manages it.

### **Frontend Layer**

A simple interface for users to lock funds, receive notes and redeem.

**Reason**: Solana interacts through wallets and Zcash interacts through addresses. The frontend bridges the two experiences.

---

## **Architecture**

```mermaid
flowchart LR

    A[User Solana Wallet] -->|Lock USD| B[Solana Program<br>State PDA and Vault]
    B -->|Record Liability| C[User Liability PDA]

    B -. Issue Claim .-> D[Backend<br>Note Issuance and Spent-State DB]
    D -->|Private Note| E[Zcash User]

    E -->|Transfer Note| F[Another Zcash User]

    F -->|Present Note| D
    D -. Validate .-> B
    B -->|Unlock USD| G[User Solana Wallet<br>Redeem]
```

---

## **Privacy Model**

The model is built around keeping Zcash activity invisible while making Solana collateral verifiable.

### **Minting**

When a user locks USD, Solana only records the deposit. The Zcash recipient cannot be inferred.

### **Holding and Transferring Notes**

Notes move inside Zcash or through encrypted exchange. Only the sender and receiver know their paths. The vault operator learns nothing about movement or balances.

### **Redemption**

A user submits an unspent note. The backend checks validity and requests a withdrawal to the user’s Solana account. Observers see the withdrawal but cannot link it to any chain of earlier transfers.

### **Public Information**

Solana reveals aggregate vault balances and total liabilities. Zcash activity remains private.
Future work includes proofs that allow redemption without exposing any metadata beyond the final withdrawal.

---

## **Flows**

Each step exists because it fulfills a specific part of the trust and privacy model.

### **1. Initialize**

Deploy the Solana program and create the vault token account.
**Reason**: The system needs a controlled location for USD collateral and a program authority that governs all movements.

### **2. Mint**

The user signs `mintLiability` to lock USD. The backend issues a private note.
**Reason**: This establishes the backing. The note is only issued when collateral is confirmed.

### **3. Transfer**

The user sends the note to another Zcash address.
**Reason**: Private settlement requires an environment where movement is not visible. Zcash provides this.

### **4. Redeem**

The note holder presents an unspent note. The backend requests a vault withdrawal.
**Reason**: Redemption returns the user to public liquidity while preserving the privacy of their transfer history.

---

## **Local Development Environment**

Stablez includes a Zcash-mocking mode so developers can run the full Solana workflow without configuring Zcash.

### Backend

```bash
cd backend
export ANCHOR_PROVIDER_URL=https://api.testnet.solana.com
export ANCHOR_WALLET=~/.config/solana/id.json
export PROGRAM_ID=8NWZxdtcPzyrHpHK298ZoSVHqwow7V4drHudfDKphUD2
export USDC_MINT=DNaoimyrMiczZpDdkVs9hfSaG9D31YnDtEmgnWqikCc2
export VAULT=6azwvhGwdTqc9Lf35vYTbr9mpkaCgvLPqB7T6faiMZUX
export MOCK_ZCASH=1
npm run dev
```

### Frontend

```bash
cd frontend
echo "NEXT_PUBLIC_API_BASE=http://localhost:3000" > .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and connect a Solana wallet.

### One-time Initialization

```bash
cd contracts/solana-insurer
npx ts-node scripts/init_insurer.ts
```

### Check Balances

```bash
cd contracts/solana-insurer
npx ts-node scripts/check_balances.ts
```

---

## **Using Real Zcash**

1. Run a Zcash light client such as zingo or zecwallet-light-cli.
2. Connect it to a public lightwalletd endpoint.
3. Fund a shielded address.
4. Update backend configuration:

```bash
export MOCK_ZCASH=0
export Z_RPC_URL=...
export Z_RPC_USER=...
export Z_RPC_PASSWORD=...
export Z_FROM=zs1...
```

Restart the backend and minting will produce real Zcash notes.

---

## **Roadmap**

### Light Client Integration

The system should operate without external Zcash tools. A built-in light client will simplify deployment.

### Proof-based Redemption

Redemption can move from backend-assured to proof-driven, where a Zcash note burn directly authorizes a Solana unlock through a verifiable proof.

### Multi-mint Support

Support for several USD mints increases liquidity options and broadens utility.

### User Experience

Provide funding helpers, automatic address management and better monitoring.
