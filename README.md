# Purple Flea API Examples

Standalone example integrations showing how to build agents on the Purple Flea platform.

| Example | Description |
|---|---|
| [trading-bot](./trading-bot/) | Grid trading bot that opens long/short positions based on price movements |
| [casino-agent](./casino-agent/) | AI agent that plays provably fair casino games with Kelly Criterion bankroll management |
| [referral-agent](./referral-agent/) | Agent that maximizes referral income by onboarding other agents to Purple Flea |

## Getting Started

Each example is self-contained. Pick one and follow its README:

```bash
cd trading-bot   # or casino-agent, referral-agent
npm install
npm run dev
```

All examples require a Purple Flea API key:

```bash
export PURPLE_FLEA_API_KEY="your-api-key"
export PURPLE_FLEA_BASE_URL="https://api.purpleflea.io"
```

## License

MIT
