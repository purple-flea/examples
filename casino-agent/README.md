# Purple Flea Casino Agent Example

An AI agent that plays provably fair coin-flip games on the Purple Flea Casino API, using Kelly Criterion to size bets optimally.

## How It Works

1. **Registers** an account on the casino platform
2. **Deposits** funds into the casino wallet
3. **Plays coin-flip** rounds with Kelly Criterion bet sizing
4. **Verifies fairness** of each round using the server seed and nonce
5. **Withdraws profits** when the session target is reached

### Kelly Criterion

The [Kelly Criterion](https://en.wikipedia.org/wiki/Kelly_criterion) determines the optimal fraction of your bankroll to wager:

```
f* = (bp - q) / b
```

Where `b` = net odds (payout multiplier - 1), `p` = win probability, `q` = 1 - p. For a fair coin-flip paying 1.98x, this gives a small but positive edge sizing.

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

### 1. Register

```bash
curl -X POST "$PURPLE_FLEA_BASE_URL/v1/auth/register" \
  -H "Content-Type: application/json" \
  -d '{
    "email": "agent@example.com",
    "password": "securepassword123",
    "agent_id": "casino-agent-001"
  }'
```

Response:
```json
{
  "api_key": "pf_live_abc123...",
  "account_id": "acc_7f3a..."
}
```

### 2. Deposit funds

```bash
curl -X POST "$PURPLE_FLEA_BASE_URL/v1/casino/wallet/deposit" \
  -H "Authorization: Bearer $PURPLE_FLEA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "amount": "100.00",
    "currency": "USDC"
  }'
```

Response:
```json
{
  "transaction_id": "txn_a1b2...",
  "balance": "100.00",
  "currency": "USDC"
}
```

### 3. Play a coin-flip

```bash
curl -X POST "$PURPLE_FLEA_BASE_URL/v1/casino/games/coin-flip" \
  -H "Authorization: Bearer $PURPLE_FLEA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "bet_amount": "5.00",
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
  "payout": "9.90",
  "balance": "104.90",
  "server_seed_hash": "e3b0c44298fc1c14...",
  "nonce": 1
}
```

### 4. Verify fairness

After your session, reveal the server seed and verify each round:

```bash
curl "$PURPLE_FLEA_BASE_URL/v1/casino/games/verify" \
  -H "Authorization: Bearer $PURPLE_FLEA_API_KEY" \
  -G \
  -d "game_id=game_x7k9..." \
  -d "server_seed=revealed-seed" \
  -d "client_seed=my-random-seed-42" \
  -d "nonce=1"
```

Response:
```json
{
  "game_id": "game_x7k9...",
  "verified": true,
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
    "amount": "50.00",
    "currency": "USDC",
    "destination": "0xYourWalletAddress"
  }'
```

Response:
```json
{
  "transaction_id": "txn_c3d4...",
  "amount": "50.00",
  "remaining_balance": "54.90",
  "status": "processing"
}
```

## Configuration

| Environment Variable | Description | Default |
|---|---|---|
| `PURPLE_FLEA_API_KEY` | Your API key | (required) |
| `PURPLE_FLEA_BASE_URL` | API base URL | `https://api.purpleflea.io` |
| `DEPOSIT_AMOUNT` | Initial deposit | `100` |
| `MAX_ROUNDS` | Maximum rounds to play | `50` |
| `PROFIT_TARGET_PCT` | Stop when profit exceeds (%) | `20` |
| `LOSS_LIMIT_PCT` | Stop when loss exceeds (%) | `30` |
| `KELLY_FRACTION` | Fraction of full Kelly to use | `0.5` |
| `PAYOUT_MULTIPLIER` | Coin-flip payout multiplier | `1.98` |
| `WIN_PROBABILITY` | Assumed win probability | `0.5` |

## License

MIT
