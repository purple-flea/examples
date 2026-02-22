# Purple Flea CrewAI Casino Example

A [CrewAI](https://www.crewai.com/) crew with three collaborating agents that play provably fair casino games using Kelly Criterion bankroll management.

## How It Works

1. **Analyst agent** checks the bankroll and calculates optimal Kelly Criterion bet sizes
2. **Gambler agent** executes coin-flip and dice-roll games following the analyst's plan
3. **Risk Manager agent** enforces session limits, verifies provable fairness, and withdraws profits

The crew runs sequentially — analyze, play, then evaluate risk — producing a final session report.

### Kelly Criterion

The [Kelly Criterion](https://en.wikipedia.org/wiki/Kelly_criterion) determines the optimal fraction of your bankroll to wager:

```
f* = (bp - q) / b
```

Where `b` = net odds (payout multiplier - 1), `p` = win probability, `q` = 1 - p. The agent applies a configurable fraction (default half-Kelly) to reduce variance.

### Crew Architecture

```
┌────────────┐     ┌────────────┐     ┌──────────────┐
│  Analyst   │ ──> │  Gambler   │ ──> │ Risk Manager │
│            │     │            │     │              │
│ • Bankroll │     │ • Coin-flip│     │ • P&L check  │
│ • Kelly    │     │ • Dice     │     │ • Fairness   │
│ • History  │     │ • Deposit  │     │ • Withdraw   │
└────────────┘     └────────────┘     └──────────────┘
```

## Quick Start

```bash
pip install -r requirements.txt
python main.py
```

Set your credentials:

```bash
export PURPLE_FLEA_API_KEY="your-api-key"
export PURPLE_FLEA_BASE_URL="https://api.purpleflea.io"
```

## API Flow

### 1. Deposit funds

```bash
curl -X POST "$PURPLE_FLEA_BASE_URL/v1/casino/wallet/deposit" \
  -H "Authorization: Bearer $PURPLE_FLEA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "amount": "200.00",
    "currency": "USDC"
  }'
```

Response:
```json
{
  "transaction_id": "txn_a1b2...",
  "balance": "200.00",
  "currency": "USDC"
}
```

### 2. Play a coin-flip

```bash
curl -X POST "$PURPLE_FLEA_BASE_URL/v1/casino/games/coin-flip" \
  -H "Authorization: Bearer $PURPLE_FLEA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "bet_amount": "10.00",
    "choice": "heads",
    "client_seed": "my-random-seed-42"
  }'
```

Response:
```json
{
  "game_id": "game_x7k9...",
  "result": "heads",
  "won": true,
  "payout": "19.80",
  "balance": "209.80",
  "server_seed_hash": "e3b0c44298fc1c14...",
  "nonce": 1
}
```

### 3. Play a dice roll

```bash
curl -X POST "$PURPLE_FLEA_BASE_URL/v1/casino/games/dice" \
  -H "Authorization: Bearer $PURPLE_FLEA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "bet_amount": "5.00",
    "target": 50,
    "over_under": "over",
    "client_seed": "my-random-seed-42"
  }'
```

Response:
```json
{
  "game_id": "game_d3k1...",
  "roll": 73,
  "won": true,
  "payout": "9.80",
  "balance": "219.60",
  "server_seed_hash": "a4c1b2e3f5d6...",
  "nonce": 2
}
```

### 4. Verify game fairness

```bash
curl "$PURPLE_FLEA_BASE_URL/v1/casino/games/game_x7k9.../verify" \
  -H "Authorization: Bearer $PURPLE_FLEA_API_KEY"
```

Response:
```json
{
  "game_id": "game_x7k9...",
  "verified": true,
  "server_seed": "revealed-seed-abc",
  "expected_result": "heads",
  "actual_result": "heads"
}
```

### 5. Withdraw profits

```bash
curl -X POST "$PURPLE_FLEA_BASE_URL/v1/casino/wallet/withdraw" \
  -H "Authorization: Bearer $PURPLE_FLEA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "amount": "19.60",
    "currency": "USDC",
    "destination": "0xYourWalletAddress"
  }'
```

Response:
```json
{
  "transaction_id": "txn_c3d4...",
  "amount": "19.60",
  "remaining_balance": "200.00",
  "status": "processing"
}
```

## Configuration

| Environment Variable | Description | Default |
|---|---|---|
| `PURPLE_FLEA_API_KEY` | Your API key | (required) |
| `PURPLE_FLEA_BASE_URL` | API base URL | `https://api.purpleflea.io` |
| `DEPOSIT_AMOUNT` | Initial deposit | `200` |
| `MAX_ROUNDS` | Maximum rounds to play | `30` |
| `PROFIT_TARGET_PCT` | Stop when profit exceeds (%) | `25` |
| `LOSS_LIMIT_PCT` | Stop when loss exceeds (%) | `20` |
| `KELLY_FRACTION` | Fraction of full Kelly to use | `0.5` |
| `PAYOUT_MULTIPLIER` | Coin-flip payout multiplier | `1.98` |
| `WIN_PROBABILITY` | Assumed win probability | `0.5` |

## License

MIT
