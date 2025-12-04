import axios from "axios";
import { randomBytes } from "crypto";

const MOCK = process.env.MOCK_ZCASH === "1";

// Basic JSON-RPC helper (used only if MOCK_ZCASH=0)
const Z_RPC_URL = process.env.Z_RPC_URL || "http://127.0.0.1:8232";
const Z_RPC_USER = process.env.Z_RPC_USER || "rpcuser";
const Z_RPC_PASSWORD = process.env.Z_RPC_PASSWORD || "rpcpassword";
const Z_FROM = process.env.Z_FROM || ""; // unified or sapling address to spend from

async function zRpc(method: string, params: any[] = []) {
  const resp = await axios.post(
    Z_RPC_URL,
    {
      jsonrpc: "2.0",
      id: "1",
      method,
      params,
    },
    {
      auth: {
        username: Z_RPC_USER,
        password: Z_RPC_PASSWORD,
      },
    }
  );
  if (resp.data.error) {
    throw new Error(resp.data.error.message || "zcash rpc error");
  }
  return resp.data.result;
}

function fakeZAddr() {
  const raw = randomBytes(32).toString("hex");
  // looks like a UA-ish placeholder; not real
  return `u1${raw.slice(0, 60)}`;
}

function fakeTxId() {
  return `tx_${randomBytes(16).toString("hex")}`;
}

export async function sendShielded(zaddr: string, memo: object) {
  if (MOCK) {
    return {
      txid: fakeTxId(),
      to: zaddr || fakeZAddr(),
      memo,
    };
  }

  if (!Z_FROM) {
    throw new Error("Z_FROM not configured for shielded send");
  }
  const recipients = [
    {
      address: zaddr,
      amount: Number(memo["amount"] ?? 0) || 0.0001,
      memo: JSON.stringify(memo),
    },
  ];

  const opid = await zRpc("z_sendmany", [Z_FROM, recipients]);
  try {
    const status = await zRpc("z_getoperationstatus", [[opid]]);
    if (status && status[0]?.result?.txid) {
      return { txid: status[0].result.txid, opid };
    }
  } catch (_) {
    // ignore and return opid
  }
  return { opid };
}
