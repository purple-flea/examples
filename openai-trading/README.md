# Purple Flea OpenAI Trading Agent Example

An autonomous trading agent powered by [OpenAI function calling](https://platform.openai.com/docs/guides/function-calling). The LLM decides when to open/close positions, set stop-losses, and manage risk based on real-time market data from the Purple Flea Trading API.

## How It Works

1. **System prompt** sets the trading rules: symbol, risk limits, and strategy guidelines
2. **Agent analyzes** price history and current market conditions via function calls
3. **Opens positions** with stop-losses and take-profits based on its analysis
4. **Monitors positions** each cycle, adjusting stops or closing as conditions change
5. **Closes all positions** and reports a session summary on the final cycle

### Function Calling Architecture

```
┌──────────────────┐          ┌──────────────────┐
│   OpenAI GPT-4o  │  tools   │  Purple Flea API │
│                  │ -------> │                  │
│  • Analyze       │          │  • Markets       │
│  • Decide        │ <------- │  • Positions     │
│  • Act           │  results │  • Price data    │
└──────────────────┘          └──────────────────┘
```

The agent has 9 tools available: `get_markets`, `get_price`, `get_account_balance`, `open_position`, `close_position`, `set_stop_loss`, `set_take_profit`, `list_positions`, and `get_price_history`.

## Quick Start

```bash
pip install -r requirements.txt
python main.py
```

Set your credentials:

```bash
export PURPLE_FLEA_API_KEY="your-api-key"
export PURPLE_FLEA_BASE_URL="https://api.purpleflea.io"
export OPENAI_API_KEY="sk-..."
```

## API Flow

### 1. Check available markets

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

### 2. Get price history

```bash
curl "$PURPLE_FLEA_BASE_URL/v1/trading/markets/BTC-USD/candles?interval=1h&limit=20" \
  -H "Authorization: Bearer $PURPLE_FLEA_API_KEY"
```

Response:
```json
{
  "symbol": "BTC-USD",
  "interval": "1h",
  "candles": [
    { "time": "2025-04-10T12:00:00Z", "open": "67500.00", "high": "67800.00", "low": "67200.00", "close": "67650.00", "volume": "12.5" }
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
    "leverage": 3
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
  "leverage": 3,
  "status": "open"
}
```

### 4. Set stop-loss and take-profit

```bash
curl -X PUT "$PURPLE_FLEA_BASE_URL/v1/trading/positions/pos_9d2e.../stop-loss" \
  -H "Authorization: Bearer $PURPLE_FLEA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{ "stop_price": "66200.00" }'
```

```bash
curl -X PUT "$PURPLE_FLEA_BASE_URL/v1/trading/positions/pos_9d2e.../take-profit" \
  -H "Authorization: Bearer $PURPLE_FLEA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{ "take_profit_price": "69000.00" }'
```

### 5. Close position

```bash
curl -X DELETE "$PURPLE_FLEA_BASE_URL/v1/trading/positions/pos_9d2e..." \
  -H "Authorization: Bearer $PURPLE_FLEA_API_KEY"
```

Response:
```json
{
  "position_id": "pos_9d2e...",
  "realized_pnl": "14.58",
  "status": "closed"
}
```

## Configuration

| Environment Variable | Description | Default |
|---|---|---|
| `PURPLE_FLEA_API_KEY` | Your Purple Flea API key | (required) |
| `PURPLE_FLEA_BASE_URL` | API base URL | `https://api.purpleflea.io` |
| `OPENAI_API_KEY` | Your OpenAI API key | (required) |
| `OPENAI_MODEL` | OpenAI model to use | `gpt-4o` |
| `TRADING_SYMBOL` | Market to trade | `BTC-USD` |
| `MAX_CYCLES` | Maximum agent cycles | `20` |
| `RISK_PER_TRADE_PCT` | Max risk per trade (%) | `2` |

## License

MIT
