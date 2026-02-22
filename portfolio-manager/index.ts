/**
 * Purple Flea Portfolio Manager
 *
 * Manages a diversified portfolio across both casino and trading,
 * allocating capital based on configurable weights, tracking P&L
 * across all activities, and rebalancing when allocations drift.
 */

const BASE_URL = process.env.PURPLE_FLEA_BASE_URL ?? "https://api.purpleflea.io";
const API_KEY = process.env.PURPLE_FLEA_API_KEY ?? "";
const TOTAL_CAPITAL = Number(process.env.TOTAL_CAPITAL ?? "1000");
const TRADING_WEIGHT = Number(process.env.TRADING_WEIGHT ?? "0.7"); // 70% trading
const CASINO_WEIGHT = Number(process.env.CASINO_WEIGHT ?? "0.3"); // 30% casino
const REBALANCE_THRESHOLD_PCT = Number(process.env.REBALANCE_THRESHOLD_PCT ?? "10");
const POLL_INTERVAL_MS = Number(process.env.POLL_INTERVAL_MS ?? "10000");
const MAX_CASINO_ROUNDS_PER_CYCLE = Number(process.env.MAX_CASINO_ROUNDS_PER_CYCLE ?? "3");
const KELLY_FRACTION = Number(process.env.KELLY_FRACTION ?? "0.25"); // quarter-Kelly for safety
const PAYOUT_MULTIPLIER = Number(process.env.PAYOUT_MULTIPLIER ?? "1.98");
const WIN_PROBABILITY = Number(process.env.WIN_PROBABILITY ?? "0.5");
const TRADING_SYMBOLS = (process.env.TRADING_SYMBOLS ?? "BTC-USD,ETH-USD").split(",");

// -- Types ------------------------------------------------------------------

interface AccountBalance {
  total_balance: string;
  available_balance: string;
  margin_used: string;
  unrealized_pnl: string;
}

interface CasinoBalance {
  balance: string;
  currency: string;
}

interface Position {
  position_id: string;
  market: string;
  side: "long" | "short";
  size: string;
  entry_price: string;
  mark_price?: string;
  unrealized_pnl?: string;
  realized_pnl?: string;
  leverage: number;
  status: string;
}

interface PriceData {
  symbol: string;
  price: string;
  timestamp: string;
}

interface GameResult {
  game_id: string;
  result: string;
  won: boolean;
  payout: string;
  balance: string;
}

interface PortfolioSnapshot {
  timestamp: string;
  trading_value: number;
  casino_value: number;
  total_value: number;
  trading_pct: number;
  casino_pct: number;
  total_pnl: number;
  total_pnl_pct: number;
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

// -- Trading functions -------------------------------------------------------

async function getTradingBalance(): Promise<AccountBalance> {
  return api<AccountBalance>("GET", "/v1/trading/account/balance");
}

async function getPrice(symbol: string): Promise<number> {
  const data = await api<PriceData>("GET", `/v1/trading/markets/${symbol}/price`);
  return parseFloat(data.price);
}

async function getPositions(): Promise<Position[]> {
  const data = await api<{ positions: Position[] }>("GET", "/v1/trading/positions");
  return data.positions.filter((p) => p.status === "open");
}

async function openPosition(
  symbol: string,
  side: "long" | "short",
  size: string,
  leverage: number,
): Promise<Position> {
  return api<Position>("POST", "/v1/trading/positions", {
    market: symbol,
    side,
    size,
    leverage,
  });
}

async function closePosition(positionId: string): Promise<Position> {
  return api<Position>("DELETE", `/v1/trading/positions/${positionId}`);
}

async function setStopLoss(positionId: string, stopPrice: number): Promise<void> {
  await api("PUT", `/v1/trading/positions/${positionId}/stop-loss`, {
    stop_price: stopPrice.toFixed(2),
  });
}

// -- Casino functions --------------------------------------------------------

async function getCasinoBalance(): Promise<number> {
  const data = await api<CasinoBalance>("GET", "/v1/casino/wallet/balance");
  return parseFloat(data.balance);
}

async function casinoDeposit(amount: number): Promise<void> {
  await api("POST", "/v1/casino/wallet/deposit", {
    amount: amount.toFixed(2),
    currency: "USDC",
  });
}

async function casinoWithdraw(amount: number): Promise<void> {
  await api("POST", "/v1/casino/wallet/withdraw", {
    amount: amount.toFixed(2),
    currency: "USDC",
    destination: "trading-account", // internal transfer
  });
}

async function playCoinFlip(betAmount: number): Promise<GameResult> {
  const { randomBytes } = await import("node:crypto");
  return api<GameResult>("POST", "/v1/casino/games/coin-flip", {
    bet_amount: betAmount.toFixed(2),
    choice: "heads",
    client_seed: randomBytes(16).toString("hex"),
  });
}

// -- Kelly Criterion ---------------------------------------------------------

function kellyBetSize(bankroll: number): number {
  const b = PAYOUT_MULTIPLIER - 1;
  const p = WIN_PROBABILITY;
  const q = 1 - p;
  const fullKelly = (b * p - q) / b;
  const fraction = Math.max(0, fullKelly) * KELLY_FRACTION;
  const bet = Math.max(1, Math.floor(bankroll * fraction * 100) / 100);
  return Math.min(bet, bankroll);
}

// -- Portfolio logic ---------------------------------------------------------

function computeSnapshot(tradingValue: number, casinoValue: number): PortfolioSnapshot {
  const total = tradingValue + casinoValue;
  return {
    timestamp: new Date().toISOString(),
    trading_value: tradingValue,
    casino_value: casinoValue,
    total_value: total,
    trading_pct: total > 0 ? (tradingValue / total) * 100 : 0,
    casino_pct: total > 0 ? (casinoValue / total) * 100 : 0,
    total_pnl: total - TOTAL_CAPITAL,
    total_pnl_pct: ((total - TOTAL_CAPITAL) / TOTAL_CAPITAL) * 100,
  };
}

function needsRebalance(snapshot: PortfolioSnapshot): boolean {
  const targetTradingPct = TRADING_WEIGHT * 100;
  const targetCasinoPct = CASINO_WEIGHT * 100;
  const tradingDrift = Math.abs(snapshot.trading_pct - targetTradingPct);
  const casinoDrift = Math.abs(snapshot.casino_pct - targetCasinoPct);
  return tradingDrift > REBALANCE_THRESHOLD_PCT || casinoDrift > REBALANCE_THRESHOLD_PCT;
}

async function rebalance(snapshot: PortfolioSnapshot): Promise<void> {
  const targetTrading = snapshot.total_value * TRADING_WEIGHT;
  const targetCasino = snapshot.total_value * CASINO_WEIGHT;

  if (snapshot.casino_value > targetCasino) {
    // Move excess from casino to trading
    const excess = snapshot.casino_value - targetCasino;
    console.log(`  Rebalance: moving ${excess.toFixed(2)} from casino → trading`);
    await casinoWithdraw(excess);
  } else if (snapshot.trading_value > targetTrading) {
    // Move excess from trading to casino
    const excess = snapshot.trading_value - targetTrading;
    console.log(`  Rebalance: moving ${excess.toFixed(2)} from trading → casino`);
    await casinoDeposit(excess);
  }
}

function printPortfolio(snapshot: PortfolioSnapshot, positions: Position[]) {
  console.log("\n====== Portfolio Dashboard ======");
  console.log(`Total value:    $${snapshot.total_value.toFixed(2)}  (${snapshot.total_pnl >= 0 ? "+" : ""}${snapshot.total_pnl_pct.toFixed(1)}%)`);
  console.log(`Trading:        $${snapshot.trading_value.toFixed(2)}  (${snapshot.trading_pct.toFixed(1)}% — target ${(TRADING_WEIGHT * 100).toFixed(0)}%)`);
  console.log(`Casino:         $${snapshot.casino_value.toFixed(2)}  (${snapshot.casino_pct.toFixed(1)}% — target ${(CASINO_WEIGHT * 100).toFixed(0)}%)`);
  console.log(`P&L:            $${snapshot.total_pnl >= 0 ? "+" : ""}${snapshot.total_pnl.toFixed(2)}`);

  if (positions.length > 0) {
    console.log(`\nOpen positions (${positions.length}):`);
    for (const p of positions) {
      const pnl = p.unrealized_pnl ?? "0.00";
      console.log(`  ${p.market} ${p.side} ${p.size} @ ${p.entry_price} — PnL: ${pnl} (${p.position_id})`);
    }
  }

  console.log("=================================");
}

// -- Trading strategy (simple momentum) -------------------------------------

async function tradingCycle(tradingCapital: number): Promise<void> {
  const positions = await getPositions();

  // Check existing positions for stop/profit conditions
  for (const pos of positions) {
    if (pos.status !== "open") continue;
    const price = await getPrice(pos.market);
    const entry = parseFloat(pos.entry_price);
    const pnlPct =
      pos.side === "long"
        ? ((price - entry) / entry) * 100
        : ((entry - price) / entry) * 100;

    // Take profit at 5%
    if (pnlPct >= 5) {
      console.log(`  Taking profit on ${pos.position_id} (${pnlPct.toFixed(1)}%)`);
      await closePosition(pos.position_id);
    }
  }

  // Open new positions if we have capacity (max 1 per symbol)
  const openSymbols = new Set(positions.filter((p) => p.status === "open").map((p) => p.market));
  const maxPositionValue = tradingCapital * 0.3; // max 30% per position

  for (const symbol of TRADING_SYMBOLS) {
    if (openSymbols.has(symbol)) continue;

    const price = await getPrice(symbol);
    const size = (maxPositionValue / price).toFixed(4);

    // Simple strategy: alternate long/short based on position count
    const side: "long" | "short" = positions.length % 2 === 0 ? "long" : "short";

    const pos = await openPosition(symbol, side, size, 2);
    const stopPrice =
      side === "long"
        ? price * 0.97 // 3% stop
        : price * 1.03;
    await setStopLoss(pos.position_id, stopPrice);
    console.log(`  Opened ${side} ${symbol} size ${size} @ ${pos.entry_price}`);
  }
}

// -- Casino strategy (Kelly Criterion) --------------------------------------

async function casinoCycle(casinoBankroll: number): Promise<void> {
  let bankroll = casinoBankroll;

  for (let i = 0; i < MAX_CASINO_ROUNDS_PER_CYCLE; i++) {
    const bet = kellyBetSize(bankroll);
    if (bet <= 0 || bet > bankroll) break;

    const result = await playCoinFlip(bet);
    bankroll = parseFloat(result.balance);

    console.log(
      `  Casino round ${i + 1}: bet ${bet.toFixed(2)} → ${result.result} ` +
        `${result.won ? "WIN" : "LOSS"} — balance: ${bankroll.toFixed(2)}`,
    );
  }
}

// -- Main loop ---------------------------------------------------------------

async function main() {
  if (!API_KEY) {
    console.error("Set PURPLE_FLEA_API_KEY before running.");
    process.exit(1);
  }

  console.log("Purple Flea Portfolio Manager");
  console.log(`Total capital:  $${TOTAL_CAPITAL}`);
  console.log(`Allocation:     ${(TRADING_WEIGHT * 100).toFixed(0)}% trading / ${(CASINO_WEIGHT * 100).toFixed(0)}% casino`);
  console.log(`Rebalance at:   ${REBALANCE_THRESHOLD_PCT}% drift`);
  console.log(`Symbols:        ${TRADING_SYMBOLS.join(", ")}`);

  // Initial allocation
  const tradingAllocation = TOTAL_CAPITAL * TRADING_WEIGHT;
  const casinoAllocation = TOTAL_CAPITAL * CASINO_WEIGHT;

  console.log(`\nInitial deposit: $${casinoAllocation.toFixed(2)} → casino wallet`);
  await casinoDeposit(casinoAllocation);

  let cycle = 0;

  while (true) {
    cycle++;
    console.log(`\n--- Cycle ${cycle} ---`);

    try {
      // Get current values
      const [tradingBal, casinoBal, positions] = await Promise.all([
        getTradingBalance(),
        getCasinoBalance(),
        getPositions(),
      ]);

      const tradingValue = parseFloat(tradingBal.total_balance);
      const casinoValue = casinoBal;

      // Compute portfolio snapshot
      const snapshot = computeSnapshot(tradingValue, casinoValue);
      printPortfolio(snapshot, positions);

      // Rebalance if needed
      if (needsRebalance(snapshot)) {
        console.log("\n  Portfolio drift detected — rebalancing...");
        await rebalance(snapshot);
      }

      // Run trading strategy
      console.log("\n  Running trading cycle...");
      await tradingCycle(tradingValue);

      // Run casino strategy
      console.log("\n  Running casino cycle...");
      await casinoCycle(casinoValue);
    } catch (err) {
      console.error("Cycle error:", err);
    }

    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
  }
}

main();
