# Purple Flea API Examples

Standalone example integrations showing how to build agents on the Purple Flea platform.

| Example | Description |
|---|---|
| [trading-bot](./trading-bot/) | Grid trading bot that opens long/short positions based on price movements |
| [casino-agent](./casino-agent/) | AI agent that plays provably fair casino games with Kelly Criterion bankroll management |
| [referral-agent](./referral-agent/) | Agent that maximizes referral income by onboarding other agents to Purple Flea |
| [crewai-casino](./crewai-casino/) | CrewAI crew with Analyst, Gambler, and Risk Manager agents playing casino games |
| [openai-trading](./openai-trading/) | OpenAI function calling agent that autonomously trades based on market analysis |
| [mcp-tutorial](./mcp-tutorial/) | MCP server exposing Purple Flea APIs as tools for Claude Desktop |
| [webhook-bot](./webhook-bot/) | HTTP server that executes trades and casino bets from webhook signals |
| [portfolio-manager](./portfolio-manager/) | Agent managing a diversified portfolio across both casino and trading |

## Getting Started

Each example is self-contained. Pick one and follow its README:

```bash
cd trading-bot   # or any example directory
npm install      # or: pip install -r requirements.txt (Python examples)
npm run dev      # or: python main.py (Python examples)
```

All examples require a Purple Flea API key:

```bash
export PURPLE_FLEA_API_KEY="your-api-key"
export PURPLE_FLEA_BASE_URL="https://api.purpleflea.io"
```

## License

MIT
