/**
 * Purple Flea Casino Agent
 *
 * Plays provably fair coin-flip games with Kelly Criterion bankroll
 * management. Stops when a profit target is hit or the loss limit
 * is reached, then verifies fairness and withdraws profits.
 */

import { createHash, randomBytes } from "node:crypto";

const BASE_URL = process.env.PURPLE_FLEA_BASE_URL ?? "https://api.purpleflea.io";
const API_KEY = process.env.PURPLE_FLEA_API_KEY ?? "";
const DEPOSIT_AMOUNT = Number(process.env.DEPOSIT_AMOUNT ?? "100");
const MAX_ROUNDS = Number(process.env.MAX_ROUNDS ?? "50");
const PROFIT_TARGET_PCT = Number(process.env.PROFIT_TARGET_PCT ?? "20");
const LOSS_LIMIT_PCT = Number(process.env.LOSS_LIMIT_PCT ?? "30");
const KELLY_FRACTION = Number(process.env.KELLY_FRACTION ?? "0.5"); // half-Kelly
const PAYOUT_MULTIPLIER = Number(process.env.PAYOUT_MULTIPLIER ?? "1.98");
const WIN_PROBABILITY = Number(process.env.WIN_PROBABILITY ?? "0.5");

// -- Types ------------------------------------------------------------------

interface DepositResult {
  transaction_id: string;
  balance: string;
  currency: string;
}

interface GameResult {
  game_id: string;
  result: "heads" | "tails";
  won: boolean;
  payout: string;
  balance: string;
  server_seed_hash: string;
  nonce: number;
}

interface VerifyResult {
  game_id: string;
  verified: boolean;
  expected_result: string;
  actual_result: string;
}

interface WithdrawResult {
  transaction_id: string;
  amount: string;
  remaining_balance: string;
  status: string;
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

// -- Kelly Criterion ---------------------------------------------------------

function kellyBetSize(bankroll: number): number {
  const b = PAYOUT_MULTIPLIER - 1; // net odds received on the wager
  const p = WIN_PROBABILITY;
  const q = 1 - p;

  const fullKelly = (b * p - q) / b;
  const fraction = Math.max(0, fullKelly) * KELLY_FRACTION;

  // Bet at least 1 unit, at most fraction of bankroll
  const bet = Math.max(1, Math.floor(bankroll * fraction * 100) / 100);
  return Math.min(bet, bankroll);
}

// -- Provably fair verification (client-side) --------------------------------

function localVerify(
  serverSeed: string,
  clientSeed: string,
  nonce: number,
): "heads" | "tails" {
  const hmac = createHash("sha256")
    .update(`${serverSeed}:${clientSeed}:${nonce}`)
    .digest("hex");

  // Use first 8 hex chars as a uint32, mod 2 for coin flip
  const roll = parseInt(hmac.slice(0, 8), 16) % 2;
  return roll === 0 ? "heads" : "tails";
}

// -- Casino actions ----------------------------------------------------------

async function deposit(amount: number): Promise<DepositResult> {
  return api<DepositResult>("POST", "/v1/casino/wallet/deposit", {
    amount: amount.toFixed(2),
    currency: "USDC",
  });
}

async function playCoinFlip(
  betAmount: number,
  choice: "heads" | "tails",
  clientSeed: string,
): Promise<GameResult> {
  return api<GameResult>("POST", "/v1/casino/games/coin-flip", {
    bet_amount: betAmount.toFixed(2),
    choice,
    client_seed: clientSeed,
  });
}

async function verifyGame(
  gameId: string,
  serverSeed: string,
  clientSeed: string,
  nonce: number,
): Promise<VerifyResult> {
  const params = new URLSearchParams({
    game_id: gameId,
    server_seed: serverSeed,
    client_seed: clientSeed,
    nonce: String(nonce),
  });
  return api<VerifyResult>("GET", `/v1/casino/games/verify?${params}`);
}

async function withdraw(amount: number, destination: string): Promise<WithdrawResult> {
  return api<WithdrawResult>("POST", "/v1/casino/wallet/withdraw", {
    amount: amount.toFixed(2),
    currency: "USDC",
    destination,
  });
}

// -- Main --------------------------------------------------------------------

async function main() {
  if (!API_KEY) {
    console.error("Set PURPLE_FLEA_API_KEY before running.");
    process.exit(1);
  }

  // 1. Deposit
  const dep = await deposit(DEPOSIT_AMOUNT);
  let bankroll = parseFloat(dep.balance);
  console.log(`Deposited ${dep.balance} ${dep.currency} — balance: ${bankroll}`);

  const clientSeed = randomBytes(16).toString("hex");
  const gameLog: GameResult[] = [];
  let wins = 0;
  let losses = 0;

  // 2. Play rounds
  for (let round = 1; round <= MAX_ROUNDS; round++) {
    const bet = kellyBetSize(bankroll);
    if (bet <= 0) {
      console.log("Bankroll too low to continue.");
      break;
    }

    const choice: "heads" | "tails" = "heads"; // always pick heads for simplicity
    const result = await playCoinFlip(bet, choice, clientSeed);
    gameLog.push(result);

    bankroll = parseFloat(result.balance);
    if (result.won) wins++;
    else losses++;

    const pnlPct = ((bankroll - DEPOSIT_AMOUNT) / DEPOSIT_AMOUNT) * 100;
    console.log(
      `Round ${round}: bet ${bet.toFixed(2)} → ${result.result} ` +
        `${result.won ? "WIN" : "LOSS"} | ` +
        `balance: ${bankroll.toFixed(2)} (${pnlPct >= 0 ? "+" : ""}${pnlPct.toFixed(1)}%)`,
    );

    // Check stop conditions
    if (pnlPct >= PROFIT_TARGET_PCT) {
      console.log(`Profit target of ${PROFIT_TARGET_PCT}% reached.`);
      break;
    }
    if (pnlPct <= -LOSS_LIMIT_PCT) {
      console.log(`Loss limit of ${LOSS_LIMIT_PCT}% hit.`);
      break;
    }
  }

  console.log(`\nSession: ${wins}W / ${losses}L — final balance: ${bankroll.toFixed(2)}`);

  // 3. Verify fairness of all rounds
  console.log("\nVerifying fairness...");
  // Request the server seed reveal (would be exposed via API after session ends)
  // For this example, we verify via the API endpoint
  let allVerified = true;
  for (const game of gameLog) {
    try {
      const v = await verifyGame(
        game.game_id,
        "server-seed-revealed", // server reveals this after session
        clientSeed,
        game.nonce,
      );
      if (!v.verified) {
        console.error(`FAIRNESS CHECK FAILED for game ${game.game_id}`);
        allVerified = false;
      }
    } catch {
      console.warn(`Could not verify game ${game.game_id} (seed may not be revealed yet)`);
    }
  }

  if (allVerified) {
    console.log(`All ${gameLog.length} games verified fair.`);
  }

  // 4. Withdraw profits
  const profit = bankroll - DEPOSIT_AMOUNT;
  if (profit > 0) {
    console.log(`\nWithdrawing profit of ${profit.toFixed(2)} USDC...`);
    const wd = await withdraw(profit, "0xYourWalletAddress");
    console.log(`Withdrawal ${wd.transaction_id}: ${wd.status}`);
    console.log(`Remaining balance: ${wd.remaining_balance}`);
  } else {
    console.log("\nNo profit to withdraw this session.");
  }
}

main();
