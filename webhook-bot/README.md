# Purple Flea Webhook Bot Example

An HTTP server that listens for incoming webhooks (price alerts, TradingView signals, custom triggers) and responds by executing trades or casino bets on the Purple Flea platform.

## How It Works

1. **Starts an HTTP server** on a configurable port (default 3000)
2. **Receives POST requests** at `/webhook` with trade or casino payloads
3. **Verifies HMAC signature** if a webhook secret is configured
4. **Executes the action** — opens/closes positions or plays casino games
5. **Returns the result** in the HTTP response

### Webhook Payload Format

**Trade signal:**
```json
{
  "type": "trade",
  "trade": {
    "action": "open",
    "symbol": "BTC-USD",
    "side": "long",
    "size": "0.01",
    "leverage": 3,
    "stop_loss_pct": 2,
    "take_profit_pct": 5
  }
}
```

**Casino bet:**
```json
{
  "type": "casino",
  "casino": {
    "action": "coin_flip",
    "amount": "10.00",
    "choice": "heads"
  }
}
```

### Supported Actions

| Type | Action | Description |
|---|---|---|
| `trade` | `open` | Open a new position with optional SL/TP |
| `trade` | `close` | Close a specific position by ID |
| `trade` | `close_all` | Close all open positions (optionally filtered by symbol) |
| `casino` | `coin_flip` | Play a coin-flip game |
| `casino` | `dice` | Play a dice-roll game |

## Quick Start

```bash
npm install
npm run dev
```

Set your credentials:

```bash
export PURPLE_FLEA_API_KEY="your-api-key"
export PURPLE_FLEA_BASE_URL="https://api.purpleflea.io"
export WEBHOOK_SECRET="your-hmac-secret"   # optional
```

### Test with curl

**Open a long position:**

```bash
curl -X POST http://localhost:3000/webhook \
  -H "Content-Type: application/json" \
  -d '{
    "type": "trade",
    "trade": {
      "action": "open",
      "symbol": "BTC-USD",
      "side": "long",
      "size": "0.01",
      "leverage": 2,
      "stop_loss_pct": 3,
      "take_profit_pct": 5
    }
  }'
```

Response:
```json
{
  "success": true,
  "result": "Opened long BTC-USD @ 67542.30 (pos_9d2e...)"
}
```

**Play a coin flip:**

```bash
curl -X POST http://localhost:3000/webhook \
  -H "Content-Type: application/json" \
  -d '{
    "type": "casino",
    "casino": {
      "action": "coin_flip",
      "amount": "25.00",
      "choice": "tails"
    }
  }'
```

Response:
```json
{
  "success": true,
  "result": "Coin flip: tails — WIN (payout: 49.50, balance: 174.50)"
}
```

**Close all positions:**

```bash
curl -X POST http://localhost:3000/webhook \
  -H "Content-Type: application/json" \
  -d '{
    "type": "trade",
    "trade": {
      "action": "close_all",
      "symbol": "BTC-USD"
    }
  }'
```

### TradingView Integration

To connect with TradingView alerts, set up an alert with a webhook URL pointing to your server and use the payload format above. Example TradingView alert message:

```json
{
  "type": "trade",
  "trade": {
    "action": "open",
    "symbol": "{{ticker}}",
    "side": "{{strategy.order.action}}",
    "size": "0.01"
  }
}
```

### Signature Verification

When `WEBHOOK_SECRET` is set, the bot verifies the `X-Webhook-Signature` header:

```bash
# Generate signature
SIGNATURE=$(echo -n '{"type":"trade",...}' | openssl dgst -sha256 -hmac "$WEBHOOK_SECRET" | cut -d' ' -f2)

# Send signed request
curl -X POST http://localhost:3000/webhook \
  -H "Content-Type: application/json" \
  -H "X-Webhook-Signature: sha256=$SIGNATURE" \
  -d '{"type":"trade",...}'
```

## API Flow

### 1. Open a position (via webhook)

The webhook handler calls:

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

### 2. Set stop-loss and take-profit

```bash
curl -X PUT "$PURPLE_FLEA_BASE_URL/v1/trading/positions/pos_9d2e.../stop-loss" \
  -H "Authorization: Bearer $PURPLE_FLEA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{ "stop_price": "65515.03" }'
```

### 3. Play a casino game (via webhook)

```bash
curl -X POST "$PURPLE_FLEA_BASE_URL/v1/casino/games/coin-flip" \
  -H "Authorization: Bearer $PURPLE_FLEA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "bet_amount": "10.00",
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
  "payout": "19.80",
  "balance": "109.80",
  "server_seed_hash": "e3b0c44298fc1c14...",
  "nonce": 1
}
```

## Configuration

| Environment Variable | Description | Default |
|---|---|---|
| `PURPLE_FLEA_API_KEY` | Your API key | (required) |
| `PURPLE_FLEA_BASE_URL` | API base URL | `https://api.purpleflea.io` |
| `PORT` | HTTP server port | `3000` |
| `WEBHOOK_SECRET` | HMAC secret for signature verification | (disabled) |
| `DEFAULT_POSITION_SIZE` | Default trade size | `0.01` |
| `DEFAULT_LEVERAGE` | Default leverage | `2` |
| `DEFAULT_BET_AMOUNT` | Default casino bet | `10.00` |

## License

MIT
