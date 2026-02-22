/**
 * Purple Flea Grid Trading Bot
 *
 * A simple grid trading bot that opens long/short positions based on
 * price movements relative to configurable grid levels.
 */

const BASE_URL = process.env.PURPLE_FLEA_BASE_URL ?? "https://api.purpleflea.io";
const API_KEY = process.env.PURPLE_FLEA_API_KEY ?? "";
const SYMBOL = process.env.TRADING_SYMBOL ?? "BTC-USD";
const GRID_SPACING_PCT = Number(process.env.GRID_SPACING_PCT ?? "2");
const POSITION_SIZE = process.env.POSITION_SIZE ?? "0.01";
const LEVERAGE = Number(process.env.LEVERAGE ?? "2");
const STOP_LOSS_PCT = Number(process.env.STOP_LOSS_PCT ?? "3");
const TAKE_PROFIT_PCT = Number(process.env.TAKE_PROFIT_PCT ?? "4");
const POLL_INTERVAL_MS = Number(process.env.POLL_INTERVAL_MS ?? "5000");

// -- Types ------------------------------------------------------------------

interface Market {
  symbol: string;
  min_size: string;
  tick_size: string;
  status: string;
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
  status: "open" | "closed";
}

interface PriceData {
  symbol: string;
  price: string;
  timestamp: string;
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

// -- Registration ------------------------------------------------------------

async function register(email: string, password: string, agentId: string) {
  const data = await api<{ api_key: string; account_id: string }>(
    "POST",
    "/v1/auth/register",
    { email, password, agent_id: agentId },
  );
  console.log(`Registered account ${data.account_id}`);
  return data;
}

// -- Market data -------------------------------------------------------------

async function getMarkets(): Promise<Market[]> {
  const data = await api<{ markets: Market[] }>("GET", "/v1/trading/markets");
  return data.markets;
}

async function getPrice(symbol: string): Promise<number> {
  const data = await api<PriceData>("GET", `/v1/trading/markets/${symbol}/price`);
  return parseFloat(data.price);
}

// -- Position management -----------------------------------------------------

async function openPosition(side: "long" | "short"): Promise<Position> {
  const pos = await api<Position>("POST", "/v1/trading/positions", {
    market: SYMBOL,
    side,
    size: POSITION_SIZE,
    leverage: LEVERAGE,
  });
  console.log(`Opened ${side} ${SYMBOL} @ ${pos.entry_price} (${pos.position_id})`);
  return pos;
}

async function setStopLoss(positionId: string, stopPrice: number): Promise<void> {
  await api("PUT", `/v1/trading/positions/${positionId}/stop-loss`, {
    stop_price: stopPrice.toFixed(2),
  });
  console.log(`  Stop-loss set at ${stopPrice.toFixed(2)} for ${positionId}`);
}

async function getPosition(positionId: string): Promise<Position> {
  return api<Position>("GET", `/v1/trading/positions/${positionId}`);
}

async function closePosition(positionId: string): Promise<Position> {
  const pos = await api<Position>("DELETE", `/v1/trading/positions/${positionId}`);
  console.log(`Closed ${positionId} — realized PnL: ${pos.realized_pnl}`);
  return pos;
}

// -- Grid logic --------------------------------------------------------------

function buildGridLevels(anchorPrice: number, count: number): number[] {
  const levels: number[] = [];
  for (let i = -count; i <= count; i++) {
    if (i === 0) continue;
    levels.push(anchorPrice * (1 + (i * GRID_SPACING_PCT) / 100));
  }
  return levels.sort((a, b) => a - b);
}

// -- Main loop ---------------------------------------------------------------

async function main() {
  if (!API_KEY) {
    console.error("Set PURPLE_FLEA_API_KEY before running.");
    process.exit(1);
  }

  // Verify the target market exists
  const markets = await getMarkets();
  const market = markets.find((m) => m.symbol === SYMBOL);
  if (!market || market.status !== "active") {
    console.error(`Market ${SYMBOL} not found or inactive.`);
    process.exit(1);
  }
  console.log(`Trading ${SYMBOL} (min size: ${market.min_size})`);

  // Get starting price and build grid
  const startPrice = await getPrice(SYMBOL);
  const gridLevels = buildGridLevels(startPrice, 3);
  console.log(`Anchor price: ${startPrice}`);
  console.log(`Grid levels: ${gridLevels.map((l) => l.toFixed(2)).join(", ")}`);

  const openPositions = new Map<string, Position>();
  const triggeredLevels = new Set<number>();
  let lastPrice = startPrice;

  // Poll loop
  while (true) {
    try {
      const price = await getPrice(SYMBOL);

      // Check if price crossed any grid level since last tick
      for (const level of gridLevels) {
        if (triggeredLevels.has(level)) continue;

        const crossedDown = lastPrice >= level && price < level;
        const crossedUp = lastPrice <= level && price > level;

        if (crossedDown) {
          // Price fell through a level — go long
          const pos = await openPosition("long");
          const stop = price * (1 - STOP_LOSS_PCT / 100);
          await setStopLoss(pos.position_id, stop);
          openPositions.set(pos.position_id, pos);
          triggeredLevels.add(level);
        } else if (crossedUp) {
          // Price rose through a level — go short
          const pos = await openPosition("short");
          const stop = price * (1 + STOP_LOSS_PCT / 100);
          await setStopLoss(pos.position_id, stop);
          openPositions.set(pos.position_id, pos);
          triggeredLevels.add(level);
        }
      }

      // Check open positions for take-profit
      for (const [id] of openPositions) {
        const pos = await getPosition(id);
        if (pos.status === "closed") {
          openPositions.delete(id);
          continue;
        }

        const entry = parseFloat(pos.entry_price);
        const pnlPct =
          pos.side === "long"
            ? ((price - entry) / entry) * 100
            : ((entry - price) / entry) * 100;

        if (pnlPct >= TAKE_PROFIT_PCT) {
          await closePosition(id);
          openPositions.delete(id);
        }
      }

      lastPrice = price;
      console.log(
        `[${new Date().toISOString()}] ${SYMBOL} = ${price.toFixed(2)}  ` +
          `open: ${openPositions.size}  triggered: ${triggeredLevels.size}/${gridLevels.length}`,
      );
    } catch (err) {
      console.error("Tick error:", err);
    }

    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
  }
}

main();
