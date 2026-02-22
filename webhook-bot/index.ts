/**
 * Purple Flea Webhook Bot
 *
 * An HTTP server that listens for incoming webhooks (price alerts,
 * TradingView signals, custom triggers) and responds by executing
 * trades or casino bets on the Purple Flea platform.
 */

import { createServer, IncomingMessage, ServerResponse } from "node:http";
import { createHmac } from "node:crypto";

const BASE_URL = process.env.PURPLE_FLEA_BASE_URL ?? "https://api.purpleflea.io";
const API_KEY = process.env.PURPLE_FLEA_API_KEY ?? "";
const PORT = Number(process.env.PORT ?? "3000");
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET ?? "";
const DEFAULT_POSITION_SIZE = process.env.DEFAULT_POSITION_SIZE ?? "0.01";
const DEFAULT_LEVERAGE = Number(process.env.DEFAULT_LEVERAGE ?? "2");
const DEFAULT_BET_AMOUNT = process.env.DEFAULT_BET_AMOUNT ?? "10.00";

// -- Types ------------------------------------------------------------------

interface TradeSignal {
  action: "open" | "close" | "close_all";
  symbol: string;
  side?: "long" | "short";
  size?: string;
  leverage?: number;
  stop_loss_pct?: number;
  take_profit_pct?: number;
  position_id?: string;
}

interface CasinoBet {
  action: "coin_flip" | "dice";
  amount?: string;
  choice?: "heads" | "tails";
  target?: number;
  over_under?: "over" | "under";
}

interface WebhookPayload {
  type: "trade" | "casino";
  trade?: TradeSignal;
  casino?: CasinoBet;
}

interface Position {
  position_id: string;
  market: string;
  side: "long" | "short";
  size: string;
  entry_price: string;
  leverage: number;
  status: string;
  realized_pnl?: string;
}

interface GameResult {
  game_id: string;
  result: string;
  won: boolean;
  payout: string;
  balance: string;
}

// -- API helpers -------------------------------------------------------------

async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      "Authorization": `Bearer ${API_KEY}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`API ${method} ${path} failed (${res.status}): ${text}`);
  }

  return res.json() as Promise<T>;
}

// -- Signature verification --------------------------------------------------

function verifySignature(payload: string, signature: string): boolean {
  if (!WEBHOOK_SECRET) return true; // skip verification if no secret configured
  const expected = createHmac("sha256", WEBHOOK_SECRET).update(payload).digest("hex");
  return signature === `sha256=${expected}`;
}

// -- Signal handlers ---------------------------------------------------------

async function handleTradeSignal(signal: TradeSignal): Promise<string> {
  if (signal.action === "open") {
    const side = signal.side ?? "long";
    const size = signal.size ?? DEFAULT_POSITION_SIZE;
    const leverage = signal.leverage ?? DEFAULT_LEVERAGE;

    const pos = await api<Position>("POST", "/v1/trading/positions", {
      market: signal.symbol,
      side,
      size,
      leverage,
    });

    const entryPrice = parseFloat(pos.entry_price);

    // Set stop-loss if requested
    if (signal.stop_loss_pct) {
      const stopPrice =
        side === "long"
          ? entryPrice * (1 - signal.stop_loss_pct / 100)
          : entryPrice * (1 + signal.stop_loss_pct / 100);

      await api("PUT", `/v1/trading/positions/${pos.position_id}/stop-loss`, {
        stop_price: stopPrice.toFixed(2),
      });
    }

    // Set take-profit if requested
    if (signal.take_profit_pct) {
      const tpPrice =
        side === "long"
          ? entryPrice * (1 + signal.take_profit_pct / 100)
          : entryPrice * (1 - signal.take_profit_pct / 100);

      await api("PUT", `/v1/trading/positions/${pos.position_id}/take-profit`, {
        take_profit_price: tpPrice.toFixed(2),
      });
    }

    return `Opened ${side} ${signal.symbol} @ ${pos.entry_price} (${pos.position_id})`;
  }

  if (signal.action === "close" && signal.position_id) {
    const pos = await api<Position>("DELETE", `/v1/trading/positions/${signal.position_id}`);
    return `Closed ${signal.position_id} — PnL: ${pos.realized_pnl}`;
  }

  if (signal.action === "close_all") {
    const data = await api<{ positions: Position[] }>("GET", "/v1/trading/positions");
    const results: string[] = [];

    for (const p of data.positions) {
      if (p.status !== "open") continue;
      if (signal.symbol && p.market !== signal.symbol) continue;

      const closed = await api<Position>("DELETE", `/v1/trading/positions/${p.position_id}`);
      results.push(`${closed.position_id}: PnL ${closed.realized_pnl}`);
    }

    return results.length > 0
      ? `Closed ${results.length} position(s):\n${results.join("\n")}`
      : "No open positions to close.";
  }

  return "Unknown trade action.";
}

async function handleCasinoBet(bet: CasinoBet): Promise<string> {
  const amount = bet.amount ?? DEFAULT_BET_AMOUNT;
  const { randomBytes } = await import("node:crypto");
  const clientSeed = randomBytes(16).toString("hex");

  if (bet.action === "coin_flip") {
    const choice = bet.choice ?? "heads";
    const result = await api<GameResult>("POST", "/v1/casino/games/coin-flip", {
      bet_amount: amount,
      choice,
      client_seed: clientSeed,
    });

    return `Coin flip: ${result.result} — ${result.won ? "WIN" : "LOSS"} ` +
      `(payout: ${result.payout}, balance: ${result.balance})`;
  }

  if (bet.action === "dice") {
    const target = bet.target ?? 50;
    const overUnder = bet.over_under ?? "over";
    const result = await api<GameResult>("POST", "/v1/casino/games/dice", {
      bet_amount: amount,
      target,
      over_under: overUnder,
      client_seed: clientSeed,
    });

    return `Dice roll: ${result.result} — ${result.won ? "WIN" : "LOSS"} ` +
      `(payout: ${result.payout}, balance: ${result.balance})`;
  }

  return "Unknown casino action.";
}

// -- HTTP server -------------------------------------------------------------

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks).toString()));
    req.on("error", reject);
  });
}

async function handleRequest(req: IncomingMessage, res: ServerResponse) {
  // Health check
  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: "ok" }));
    return;
  }

  // Webhook endpoint
  if (req.method === "POST" && req.url === "/webhook") {
    const body = await readBody(req);

    // Verify signature if secret is configured
    const signature = req.headers["x-webhook-signature"] as string ?? "";
    if (WEBHOOK_SECRET && !verifySignature(body, signature)) {
      console.error("Invalid webhook signature");
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Invalid signature" }));
      return;
    }

    let payload: WebhookPayload;
    try {
      payload = JSON.parse(body);
    } catch {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Invalid JSON" }));
      return;
    }

    console.log(`[${new Date().toISOString()}] Webhook received: ${payload.type}`);

    try {
      let result: string;

      if (payload.type === "trade" && payload.trade) {
        result = await handleTradeSignal(payload.trade);
      } else if (payload.type === "casino" && payload.casino) {
        result = await handleCasinoBet(payload.casino);
      } else {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Invalid payload type" }));
        return;
      }

      console.log(`  Result: ${result}`);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ success: true, result }));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`  Error: ${message}`);
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: message }));
    }

    return;
  }

  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "Not found" }));
}

// -- Main --------------------------------------------------------------------

function main() {
  if (!API_KEY) {
    console.error("Set PURPLE_FLEA_API_KEY before running.");
    process.exit(1);
  }

  const server = createServer(handleRequest);
  server.listen(PORT, () => {
    console.log(`Webhook bot listening on http://localhost:${PORT}`);
    console.log(`  POST /webhook  — receive trade/casino signals`);
    console.log(`  GET  /health   — health check`);
    if (WEBHOOK_SECRET) {
      console.log(`  Signature verification: enabled`);
    } else {
      console.log(`  Signature verification: disabled (set WEBHOOK_SECRET to enable)`);
    }
  });
}

main();
