"use client";

import { useEffect, useState } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "@/components/ui/tabs";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { getAssociatedTokenAddress } from "@solana/spl-token";
import { PublicKey } from "@solana/web3.js";
import {
  mintLiabilityWithWallet,
  redeemLiabilityWithWallet,
} from "@/lib/insurerClient";

type Note = {
  note_id: string;
  amount: number;
};

type WalletResponse = {
  zaddr: string;
  total: number;
  notes: {
    note_id: string;
    amount: number;
    nullifier: string;
    commitment: string;
    spent: boolean;
    zaddr: string;
  }[];
};

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE || "http://localhost:3000"; // backend
const USDC_TEST_MINT = new PublicKey("DNaoimyrMiczZpDdkVs9hfSaG9D31YnDtEmgnWqikCc2");

export default function Home() {
  const [zaddr, setZaddr] = useState("zs_alice");
  const [amount, setAmount] = useState("50");
  const [fromNoteId, setFromNoteId] = useState("");
  const [toZaddr, setToZaddr] = useState("zs_bob");
  const [redeemNoteId, setRedeemNoteId] = useState("");
  const [logs, setLogs] = useState<string[]>([]);
  const [lastNote, setLastNote] = useState<Note | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [walletData, setWalletData] = useState<WalletResponse | null>(null);
  const { connection } = useConnection();
  const wallet = useWallet();
  const { publicKey } = wallet;
  const [usdcBalance, setUsdcBalance] = useState(0);

  useEffect(() => {
    if (!publicKey) return;

    (async () => {
      try {
        const ata = await getAssociatedTokenAddress(USDC_TEST_MINT, publicKey);
        const info = await connection.getTokenAccountBalance(ata);
        const dec = info.value.decimals ?? 6;
        const ui = info.value.uiAmount ?? null;
        const amt =
          ui !== null
            ? ui
            : Number(info.value.amount ?? 0) / 10 ** dec;
        setUsdcBalance(amt || 0);
      } catch (e) {
        setUsdcBalance(0);
      }
    })();
  }, [publicKey, connection]);

  useEffect(() => {
  const load = async () => {
      try {
        const res = await fetch(`${API_BASE}/wallet/${zaddr}`);
        const data = await res.json();
        setWalletData(data);
      } catch (e) {
        // optional: log error
      }
    };

    load();
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, [zaddr]);

  const pushLog = (msg: string) =>
    setLogs((prev) => [`${new Date().toLocaleTimeString()}  ${msg}`, ...prev]);
  const pushError = (msg: string) => {
    setErrorMsg(msg);
    pushLog(`Error: ${msg}`);
  };

  async function callMint() {
    try {
      if (!publicKey) throw new Error("Connect Solana wallet");
      const amt = Number(amount);
      if (!Number.isFinite(amt) || amt <= 0) {
        throw new Error("Enter an amount greater than 0");
      }

      pushLog("Locking USDC on Solana...");
      const { sig } = await mintLiabilityWithWallet(
        amt,
        connection,
        wallet as any
      );
      pushLog(`Locked ${amt} USDC (tx: ${sig.slice(0, 8)}...)`);

      // record the note off-chain; skip Solana in backend
      const res = await fetch(`${API_BASE}/mint`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          zaddr,
          usd_amount: amt,
          skip_solana: true,
          sol_sig: sig,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "mint failed");
      const note: Note = data.note;
      setLastNote(note);
      setFromNoteId(note.note_id);
      pushLog(`Minted ${note.amount} zUSD → note ${note.note_id}`);
    } catch (e: any) {
      pushError(e.message || "Mint failed");
    }
  }

  async function callTransfer() {
    try {
      if (!walletData?.notes?.length) {
        throw new Error("No notes to transfer");
      }
      const note = walletData.notes.find((n) => n.note_id === fromNoteId);
      if (!note) throw new Error("Note not found");
      if (note.spent) throw new Error("Note already spent");

      const res = await fetch(`${API_BASE}/transfer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          from_note_id: fromNoteId,
          to_zaddr: toZaddr,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "transfer failed");
      const newNote: Note = data.newNote;
      setLastNote(newNote);
      setRedeemNoteId(newNote.note_id);
      pushLog(
        `Transferred note ${fromNoteId} → ${toZaddr}, new note ${newNote.note_id}`,
      );
    } catch (e: any) {
      pushError(e.message || "Transfer failed");
    }
  }

  async function callRedeem() {
    try {
      if (!publicKey) throw new Error("Connect Solana wallet");
      const note = walletData?.notes?.find((n) => n.note_id === redeemNoteId);
      if (!note) throw new Error("Note not found for this zaddr");
      if (note.spent) throw new Error("Note already spent");

      pushLog("Redeeming on Solana...");
      const { sig } = await redeemLiabilityWithWallet(
        note.amount,
        connection,
        wallet as any
      );
      pushLog(`Redeemed ${note.amount} USDC (tx: ${sig.slice(0, 8)}...)`);

      const res = await fetch(`${API_BASE}/redeem`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          note_id: redeemNoteId,
          skip_solana: true,
          sol_sig: sig,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "redeem failed");
      pushLog(`Redeemed note ${redeemNoteId} for ${data.redeemed} zUSD`);
    } catch (e: any) {
      pushError(e.message || "Redeem failed");
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-gradient-to-br from-zinc-950 via-zinc-950 to-zinc-900">
      {errorMsg && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-12">
          <div
            className="bg-red-900/80 text-red-100 border border-red-600 rounded-xl px-4 py-3 shadow-lg"
            role="alert"
          >
            <div className="font-semibold text-sm mb-1">Error</div>
            <div className="text-sm">{errorMsg}</div>
            <button
              className="mt-2 text-xs underline underline-offset-4"
              onClick={() => setErrorMsg(null)}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}
      <div className="w-full max-w-5xl px-6 py-10">
        <header className="mb-8 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src="/stablez_logo.png"
              alt="Stablez"
              className="h-10 w-10 rounded-lg border border-zinc-700"
            />
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">Stablez</h1>
              <p className="text-sm text-neutral-400">
                Mint, transfer and redeem private USD.
              </p>
            </div>
          </div>
          {/* <WalletMultiButton />
          {lastNote && (
            <div className="text-right text-xs text-neutral-400">
              <div className="font-mono">
                last note: {lastNote.note_id.slice(0, 8)}…
              </div>
              <div>{lastNote.amount} zUSD</div>
            </div>
          )} */}
          <div className="flex flex-col items-end gap-1">
            <WalletMultiButton className="!bg-zinc-800 !text-zinc-200 !border !border-zinc-700 hover:!bg-zinc-700" />

            {publicKey && (
              <div className="text-xs text-neutral-400">
                mUSD:{" "}
                {(usdcBalance ?? 0).toLocaleString(undefined, {
                  maximumFractionDigits: 6,
                })}
              </div>
            )}
          </div>
        </header>

        <div className="grid gap-6 md:grid-cols-[1.7fr,1.3fr]">
          <Card className="bg-zinc-900/80 border border-zinc-700 rounded-2xl shadow-lg">
            <CardHeader>
              <CardTitle className="text-sm font-medium text-neutral-200">
                Flows
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Tabs defaultValue="mint" className="w-full">
                <TabsList className="grid grid-cols-3 bg-zinc-900 border border-zinc-800 rounded-xl p-1">
                  <TabsTrigger
                    value="mint"
                    className="data-[state=active]:bg-zinc-200 data-[state=active]:text-zinc-900 text-zinc-400 hover:text-zinc-200 rounded-lg text-xs"
                  >
                    Mint
                  </TabsTrigger>
                  <TabsTrigger
                    value="transfer"
                    className="data-[state=active]:bg-zinc-200 data-[state=active]:text-zinc-900 text-zinc-400 hover:text-zinc-200 rounded-lg text-xs"
                  >
                    Transfer
                  </TabsTrigger>
                  <TabsTrigger
                    value="redeem"
                    className="data-[state=active]:bg-zinc-200 data-[state=active]:text-zinc-900 text-zinc-400 hover:text-zinc-200 rounded-lg text-xs"
                  >
                    Redeem
                  </TabsTrigger>
                </TabsList>
                <TabsContent value="mint" className="mt-6 space-y-4">
                  <div className="space-y-2">
                    <Label>Zcash address (Alice)</Label>
                    <Input
                      value={zaddr}
                      onChange={(e) => setZaddr(e.target.value)}
                      className="bg-zinc-900 border border-zinc-700 focus-visible:ring-1 focus-visible:ring-zinc-400 text-sm"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Amount (USD)</Label>
                    <Input
                      type="number"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      className="bg-zinc-900 border border-zinc-700 focus-visible:ring-1 focus-visible:ring-zinc-400 text-sm"
                    />
                  </div>
                  <Button
                    className="w-full mt-2 bg-zinc-100 text-zinc-900 hover:bg-zinc-200 transition"
                    onClick={callMint}
                  >
                    Mint zUSD note
                  </Button>
                </TabsContent>

                <TabsContent value="transfer" className="mt-6 space-y-4">
                  <div className="space-y-2">
                    <Label>From note ID</Label>
                    <Input
                      value={fromNoteId}
                      onChange={(e) => setFromNoteId(e.target.value)}
                      className="bg-zinc-900 border border-zinc-700 focus-visible:ring-1 focus-visible:ring-zinc-400 text-sm"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Recipient Zcash address (Bob)</Label>
                    <Input
                      value={toZaddr}
                      onChange={(e) => setToZaddr(e.target.value)}
                      className="bg-zinc-900 border border-zinc-700 focus-visible:ring-1 focus-visible:ring-zinc-400 text-sm"
                    />
                  </div>
                  <Button className="w-full mt-2 bg-zinc-100 text-zinc-900 hover:bg-zinc-200 transition" onClick={callTransfer}>
                    Transfer note → Bob
                  </Button>
                </TabsContent>

                <TabsContent value="redeem" className="mt-6 space-y-4">
                  <div className="space-y-2">
                    <Label>Note ID to redeem</Label>
                    <Input
                      value={redeemNoteId}
                      onChange={(e) => setRedeemNoteId(e.target.value)}
                      className="bg-zinc-900 border border-zinc-700 focus-visible:ring-1 focus-visible:ring-zinc-400 text-sm"
                    />
                  </div>
                  <Button className="w-full mt-2" onClick={callRedeem}>
                    Redeem to Solana
                  </Button>
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>

          <Card className="bg-zinc-900/80 border border-zinc-700 rounded-2xl shadow-lg">
            <CardHeader>
              <CardTitle className="text-sm font-medium text-neutral-200">
                Zcash Wallet
              </CardTitle>
              <p className="text-xs text-neutral-400">{zaddr}</p>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="text-2xl font-bold">
                {walletData?.total ?? 0} zUSD
              </div>

              <div className="space-y-2">
                <div className="text-xs text-neutral-500 uppercase tracking-wide">
                  Notes
                </div>
                <div className="space-y-2 max-h-40 overflow-auto">
                  {!walletData?.notes?.length && (
                    <div className="text-neutral-600 text-sm">
                      No notes yet. Mint to create one.
                    </div>
                  )}

                  {walletData?.notes?.map((n) => (
                    <div
                      key={n.note_id}
                      className="p-3 bg-zinc-800/60 rounded-lg border border-zinc-700 font-mono text-[11px] text-neutral-200"
                    >
                      <div>id: {n.note_id}</div>
                      <div>amount: {n.amount}</div>
                      <div>nullifier: {n.nullifier}</div>
                      <div className={n.spent ? "text-red-400" : "text-emerald-400"}>
                        {n.spent ? "spent" : "unspent"}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </main>
  );
}
