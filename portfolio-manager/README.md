# Purple Flea Portfolio Manager Example

An agent that manages a diversified portfolio across both casino and trading on the Purple Flea platform, with automatic rebalancing when allocations drift.

## How It Works

1. **Allocates capital** between trading and casino based on configurable weights (default 70/30)
2. **Runs trading cycles** — opens positions across multiple symbols with stop-losses
3. **Runs casino cycles** — plays coin-flip rounds with quarter-Kelly bet sizing
4. **Monitors portfolio** — tracks combined P&L across both activities
5. **Rebalances automatically** when allocation drifts beyond the threshold
6. **Prints a dashboard** each cycle with positions, balances, and P&L

### Portfolio Architecture

```
                    ┌─────────────────────┐
                    │  Portfolio Manager   │
                    │                     │
                    │  Capital: $1,000    │
                    │  Target: 70/30      │
                    └──────┬──────────────┘
                           │
              ┌────────────┴────────────┐
              │                         │
     ┌────────▼────────┐     ┌──────────▼──────────┐
     │  Trading (70%)  │     │   Casino (30%)       │
     │                 │     │                      │
     │  • BTC-USD      │     │  • Coin-flip         │
     │  • ETH-USD      │     │  • Kelly Criterion   │
     │  • Stop-losses  │     │  • Quarter-Kelly     │
     │  • Take-profit  │     │  • Session limits    │
     └─────────────────┘     └──────────────────────┘
```

### Rebalancing

When the actual allocation drifts more than 10% (configurable) from the target, the manager automatically transfers funds between the trading account and casino wallet to restore balance.

## Quick Start

```bash
npm install
npm run dev
```

Set your credentials:

```bash
export PURPLE_FLEA_API_KEY="your-api-key"
export PURPLE_FLEA_BASE_URL="https://api.purpleflea.io"
```

## API Flow

### 1. Check trading account balance

```bash
curl "$PURPLE_FLEA_BASE_URL/v1/trading/account/balance" \
  -H "Authorization: Bearer $PURPLE_FLEA_API_KEY"
```

Response:
```json
{
  "total_balance": "700.00",
  "available_balance": "560.00",
  "margin_used": "140.00",
  "unrealized_pnl": "12.50"
}
```

### 2. Check casino wallet balance

```bash
curl "$PURPLE_FLEA_BASE_URL/v1/casino/wallet/balance" \
  -H "Authorization: Bearer $PURPLE_FLEA_API_KEY"
```

Response:
```json
{
  "balance": "300.00",
  "currency": "USDC"
}
```

### 3. Open a trading position

```bash
curl -X POST "$PURPLE_FLEA_BASE_URL/v1/trading/positions" \
  -H "Authorization: Bearer $PURPLE_FLEA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "market": "BTC-USD",
    "side": "long",
    "size": "0.003",
    "leverage": 2
  }'
```

Response:
```json
{
  "position_id": "pos_9d2e...",
  "market": "BTC-USD",
  "side": "long",
  "size": "0.003",
  "entry_price": "67542.30",
  "leverage": 2,
  "status": "open"
}
```

### 4. Play casino round (Kelly-sized)

```bash
curl -X POST "$PURPLE_FLEA_BASE_URL/v1/casino/games/coin-flip" \
  -H "Authorization: Bearer $PURPLE_FLEA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "bet_amount": "3.00",
    "choice": "heads",
    "client_seed": "random-hex-seed"
  }'
```

Response:
```json
{
  "game_id": "game_x7k9...",
  "result": "heads",
  "won": true,
  "payout": "5.94",
  "balance": "302.94",
  "server_seed_hash": "e3b0c44298fc1c14...",
  "nonce": 1
}
```

### 5. Rebalance (internal transfer)

Casino to trading:
```bash
curl -X POST "$PURPLE_FLEA_BASE_URL/v1/casino/wallet/withdraw" \
  -H "Authorization: Bearer $PURPLE_FLEA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "amount": "25.00",
    "currency": "USDC",
    "destination": "trading-account"
  }'
```

Trading to casino:
```bash
curl -X POST "$PURPLE_FLEA_BASE_URL/v1/casino/wallet/deposit" \
  -H "Authorization: Bearer $PURPLE_FLEA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "amount": "25.00",
    "currency": "USDC"
  }'
```

## Configuration

| Environment Variable | Description | Default |
|---|---|---|
| `PURPLE_FLEA_API_KEY` | Your API key | (required) |
| `PURPLE_FLEA_BASE_URL` | API base URL | `https://api.purpleflea.io` |
| `TOTAL_CAPITAL` | Total starting capital | `1000` |
| `TRADING_WEIGHT` | Fraction allocated to trading | `0.7` |
| `CASINO_WEIGHT` | Fraction allocated to casino | `0.3` |
| `REBALANCE_THRESHOLD_PCT` | Drift % that triggers rebalance | `10` |
| `POLL_INTERVAL_MS` | Cycle interval (ms) | `10000` |
| `MAX_CASINO_ROUNDS_PER_CYCLE` | Casino rounds per cycle | `3` |
| `KELLY_FRACTION` | Fraction of full Kelly | `0.25` |
| `PAYOUT_MULTIPLIER` | Coin-flip payout multiplier | `1.98` |
| `WIN_PROBABILITY` | Assumed win probability | `0.5` |
| `TRADING_SYMBOLS` | Comma-separated symbols to trade | `BTC-USD,ETH-USD` |

## License

MIT
