# Purple Flea MCP Tutorial

A complete [Model Context Protocol](https://modelcontextprotocol.io/) (MCP) server that exposes Purple Flea trading and casino APIs as tools for Claude Desktop and other MCP-compatible clients.

## How It Works

1. **MCP server** starts on stdio and registers tools with the client
2. **Claude Desktop** (or any MCP client) discovers the available tools
3. **User asks Claude** to trade, gamble, or check balances in natural language
4. **Claude calls tools** through the MCP protocol, which hit the Purple Flea API
5. **Results are returned** to Claude for analysis and follow-up actions

### Available Tools

| Tool | Description |
|---|---|
| `list_markets` | List all trading markets |
| `get_price` | Get current price for a symbol |
| `get_price_history` | Get price candles for analysis |
| `open_position` | Open a long/short position |
| `close_position` | Close a position |
| `list_positions` | List open positions with P&L |
| `set_stop_loss` | Set stop-loss on a position |
| `casino_balance` | Check casino wallet balance |
| `casino_deposit` | Deposit into casino wallet |
| `play_coin_flip` | Play a provably fair coin-flip |
| `casino_withdraw` | Withdraw from casino wallet |

### Resources

| URI | Description |
|---|---|
| `account://balance` | Current account balance and margin info |

## Quick Start

### 1. Build the server

```bash
npm install
npm run build
```

### 2. Configure Claude Desktop

Copy the example config into your Claude Desktop settings. On macOS:

```bash
cp claude_desktop_config.json ~/Library/Application\ Support/Claude/claude_desktop_config.json
```

On Windows:
```
%APPDATA%\Claude\claude_desktop_config.json
```

Edit the config to set your actual API key and the path to this directory:

```json
{
  "mcpServers": {
    "purple-flea": {
      "command": "node",
      "args": ["dist/index.js"],
      "cwd": "/absolute/path/to/mcp-tutorial",
      "env": {
        "PURPLE_FLEA_API_KEY": "pf_live_your_key_here",
        "PURPLE_FLEA_BASE_URL": "https://api.purpleflea.io"
      }
    }
  }
}
```

### 3. Restart Claude Desktop

After saving the config, restart Claude Desktop. You should see the Purple Flea tools appear in the tools menu (hammer icon).

### 4. Start chatting

Try these prompts in Claude Desktop:

- "What markets are available on Purple Flea?"
- "Show me the BTC-USD price and recent 1h candles"
- "Open a small long position on ETH-USD with 2x leverage"
- "Deposit 50 USDC into the casino and play a coin flip"

## Development

Run the server directly for testing:

```bash
npm run dev
```

The server communicates over stdio (stdin/stdout), so you can pipe JSON-RPC messages to test it manually or use the [MCP Inspector](https://github.com/modelcontextprotocol/inspector):

```bash
npx @modelcontextprotocol/inspector tsx index.ts
```

## API Flow

### 1. List markets (via MCP tool)

The `list_markets` tool calls:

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

### 2. Get price candles (via MCP tool)

The `get_price_history` tool calls:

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

### 3. Open position (via MCP tool)

The `open_position` tool calls:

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

### 4. Play coin-flip (via MCP tool)

The `play_coin_flip` tool calls:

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

## License

MIT
