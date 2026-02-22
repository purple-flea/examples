/**
 * Purple Flea MCP Server
 *
 * A Model Context Protocol (MCP) server that exposes Purple Flea's
 * trading and casino APIs as tools for Claude Desktop and other
 * MCP-compatible clients.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const BASE_URL = process.env.PURPLE_FLEA_BASE_URL ?? "https://api.purpleflea.io";
const API_KEY = process.env.PURPLE_FLEA_API_KEY ?? "";

// -- API helper -------------------------------------------------------------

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

// -- MCP Server setup -------------------------------------------------------

const server = new McpServer({
  name: "purple-flea",
  version: "1.0.0",
});

// -- Trading tools ----------------------------------------------------------

server.tool(
  "list_markets",
  "List all available trading markets with their status, minimum size, and tick size.",
  {},
  async () => {
    const data = await api<{ markets: unknown[] }>("GET", "/v1/trading/markets");
    return { content: [{ type: "text", text: JSON.stringify(data.markets, null, 2) }] };
  },
);

server.tool(
  "get_price",
  "Get the current price for a trading pair.",
  { symbol: z.string().describe("Market symbol, e.g. BTC-USD") },
  async ({ symbol }) => {
    const data = await api<{ symbol: string; price: string; timestamp: string }>(
      "GET",
      `/v1/trading/markets/${symbol}/price`,
    );
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
  },
);

server.tool(
  "get_price_history",
  "Get recent price candles for a market.",
  {
    symbol: z.string().describe("Market symbol"),
    interval: z.enum(["1m", "5m", "15m", "1h", "4h", "1d"]).describe("Candle interval"),
    limit: z.number().optional().default(20).describe("Number of candles (max 100)"),
  },
  async ({ symbol, interval, limit }) => {
    const data = await api(
      "GET",
      `/v1/trading/markets/${symbol}/candles?interval=${interval}&limit=${limit}`,
    );
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
  },
);

server.tool(
  "open_position",
  "Open a new long or short trading position.",
  {
    symbol: z.string().describe("Market symbol"),
    side: z.enum(["long", "short"]).describe("Position direction"),
    size: z.string().describe("Position size"),
    leverage: z.number().describe("Leverage multiplier"),
  },
  async ({ symbol, side, size, leverage }) => {
    const data = await api("POST", "/v1/trading/positions", {
      market: symbol,
      side,
      size,
      leverage,
    });
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
  },
);

server.tool(
  "close_position",
  "Close an open trading position.",
  { position_id: z.string().describe("The position ID to close") },
  async ({ position_id }) => {
    const data = await api("DELETE", `/v1/trading/positions/${position_id}`);
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
  },
);

server.tool(
  "list_positions",
  "List all open trading positions with their current P&L.",
  {},
  async () => {
    const data = await api("GET", "/v1/trading/positions");
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
  },
);

server.tool(
  "set_stop_loss",
  "Set a stop-loss on an open position.",
  {
    position_id: z.string().describe("Position ID"),
    stop_price: z.string().describe("Stop-loss trigger price"),
  },
  async ({ position_id, stop_price }) => {
    const data = await api("PUT", `/v1/trading/positions/${position_id}/stop-loss`, {
      stop_price,
    });
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
  },
);

// -- Casino tools -----------------------------------------------------------

server.tool(
  "casino_balance",
  "Check the casino wallet balance.",
  {},
  async () => {
    const data = await api("GET", "/v1/casino/wallet/balance");
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
  },
);

server.tool(
  "casino_deposit",
  "Deposit funds into the casino wallet.",
  {
    amount: z.string().describe("Amount to deposit"),
    currency: z.string().optional().default("USDC").describe("Currency"),
  },
  async ({ amount, currency }) => {
    const data = await api("POST", "/v1/casino/wallet/deposit", { amount, currency });
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
  },
);

server.tool(
  "play_coin_flip",
  "Play a provably fair coin-flip game.",
  {
    bet_amount: z.string().describe("Amount to wager"),
    choice: z.enum(["heads", "tails"]).describe("Your pick"),
  },
  async ({ bet_amount, choice }) => {
    const { randomBytes } = await import("node:crypto");
    const data = await api("POST", "/v1/casino/games/coin-flip", {
      bet_amount,
      choice,
      client_seed: randomBytes(16).toString("hex"),
    });
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
  },
);

server.tool(
  "casino_withdraw",
  "Withdraw funds from the casino wallet.",
  {
    amount: z.string().describe("Amount to withdraw"),
    destination: z.string().describe("Wallet address"),
  },
  async ({ amount, destination }) => {
    const data = await api("POST", "/v1/casino/wallet/withdraw", {
      amount,
      currency: "USDC",
      destination,
    });
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
  },
);

// -- Resources --------------------------------------------------------------

server.resource(
  "account://balance",
  "account://balance",
  async () => {
    const data = await api("GET", "/v1/trading/account/balance");
    return { contents: [{ uri: "account://balance", text: JSON.stringify(data, null, 2), mimeType: "application/json" }] };
  },
);

// -- Start ------------------------------------------------------------------

async function main() {
  if (!API_KEY) {
    console.error("Set PURPLE_FLEA_API_KEY before running.");
    process.exit(1);
  }

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Purple Flea MCP server running on stdio");
}

main();
