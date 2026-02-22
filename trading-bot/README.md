# Purple Flea Trading Bot Example

A simple grid trading bot that opens long/short positions based on price movements using the Purple Flea Trading API.

## How It Works

The bot implements a basic grid trading strategy:

1. **Registers** an account and authenticates with the Trading API
2. **Fetches available markets** and selects a target pair
3. **Monitors price** at a configurable interval
4. **Opens long positions** when price drops below a grid level
5. **Opens short positions** when price rises above a grid level
6. **Sets stop-losses** on every position to limit downside
7. **Closes positions** when the profit target is hit

## Quick Start

```bash
npm install
npm run dev
```

Set your API key:

```bash
export PURPLE_FLEA_API_KEY="your-api-key"
export PURPLE_FLEA_BASE_URL="https://api.purpleflea.io"
```

## API Flow

### 1. Register an account

```bash
curl -X POST "$PURPLE_FLEA_BASE_URL/v1/auth/register" \
  -H "Content-Type: application/json" \
  -d '{
    "email": "bot@example.com",
    "password": "securepassword123",
    "agent_id": "trading-bot-001"
  }'
```

Response:
```json
{
  "api_key": "pf_live_abc123...",
  "account_id": "acc_7f3a..."
}
```

### 2. Check available markets

```bash
curl "$PURPLE_FLEA_BASE_URL/v1/trading/markets" \
  -H "Authorization: Bearer $PURPLE_FLEA_API_KEY"
```

Response:
```json
{
  "markets": [
    { "symbol": "BTC-USD", "min_size": "0.001", "tick_size": "0.01", "status": "active" },
    { "symbol": "ETH-USD", "min_size": "0.01", "tick_size": "0.01", "status": "active" }
  ]
}
```

### 3. Open a position

```bash
curl -X POST "$PURPLE_FLEA_BASE_URL/v1/trading/positions" \
  -H "Authorization: Bearer $PURPLE_FLEA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "market": "BTC-USD",
    "side": "long",
    "size": "0.01",
    "leverage": 2
  }'
```

Response:
```json
{
  "position_id": "pos_9d2e...",
  "market": "BTC-USD",
  "side": "long",
  "size": "0.01",
  "entry_price": "67542.30",
  "leverage": 2,
  "status": "open"
}
```

### 4. Set a stop-loss

```bash
curl -X PUT "$PURPLE_FLEA_BASE_URL/v1/trading/positions/pos_9d2e.../stop-loss" \
  -H "Authorization: Bearer $PURPLE_FLEA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "stop_price": "66000.00"
  }'
```

### 5. Monitor position

```bash
curl "$PURPLE_FLEA_BASE_URL/v1/trading/positions/pos_9d2e..." \
  -H "Authorization: Bearer $PURPLE_FLEA_API_KEY"
```

Response:
```json
{
  "position_id": "pos_9d2e...",
  "market": "BTC-USD",
  "side": "long",
  "size": "0.01",
  "entry_price": "67542.30",
  "mark_price": "68100.00",
  "unrealized_pnl": "5.58",
  "leverage": 2,
  "status": "open"
}
```

### 6. Close position

```bash
curl -X DELETE "$PURPLE_FLEA_BASE_URL/v1/trading/positions/pos_9d2e..." \
  -H "Authorization: Bearer $PURPLE_FLEA_API_KEY"
```

Response:
```json
{
  "position_id": "pos_9d2e...",
  "realized_pnl": "5.58",
  "status": "closed"
}
```

## Configuration

| Environment Variable | Description | Default |
|---|---|---|
| `PURPLE_FLEA_API_KEY` | Your API key | (required) |
| `PURPLE_FLEA_BASE_URL` | API base URL | `https://api.purpleflea.io` |
| `TRADING_SYMBOL` | Market to trade | `BTC-USD` |
| `GRID_SPACING_PCT` | Distance between grid levels (%) | `2` |
| `POSITION_SIZE` | Size per position | `0.01` |
| `LEVERAGE` | Leverage multiplier | `2` |
| `STOP_LOSS_PCT` | Stop-loss distance (%) | `3` |
| `TAKE_PROFIT_PCT` | Take-profit distance (%) | `4` |
| `POLL_INTERVAL_MS` | Price check interval (ms) | `5000` |

## License

MIT
