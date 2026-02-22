"""
Purple Flea OpenAI Trading Agent

An autonomous trading agent powered by OpenAI function calling. The LLM
decides when to open/close positions, set stop-losses, and manage risk
based on real-time market data from the Purple Flea Trading API.
"""

import os
import json
from openai import OpenAI

import urllib.request

BASE_URL = os.environ.get("PURPLE_FLEA_BASE_URL", "https://api.purpleflea.io")
API_KEY = os.environ.get("PURPLE_FLEA_API_KEY", "")
OPENAI_MODEL = os.environ.get("OPENAI_MODEL", "gpt-4o")
SYMBOL = os.environ.get("TRADING_SYMBOL", "BTC-USD")
MAX_CYCLES = int(os.environ.get("MAX_CYCLES", "20"))
RISK_PER_TRADE_PCT = float(os.environ.get("RISK_PER_TRADE_PCT", "2"))

client = OpenAI()  # reads OPENAI_API_KEY from env

# ---------------------------------------------------------------------------
# Purple Flea API helpers
# ---------------------------------------------------------------------------


def pf_api(method: str, path: str, body: dict | None = None) -> dict:
    """Call the Purple Flea API."""
    url = f"{BASE_URL}{path}"
    data = json.dumps(body).encode() if body else None
    req = urllib.request.Request(
        url,
        data=data,
        method=method,
        headers={
            "Authorization": f"Bearer {API_KEY}",
            "Content-Type": "application/json",
        },
    )
    with urllib.request.urlopen(req) as resp:
        return json.loads(resp.read())


# ---------------------------------------------------------------------------
# Functions exposed to OpenAI
# ---------------------------------------------------------------------------

TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "get_markets",
            "description": "List all available trading markets with their status and limits.",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_price",
            "description": "Get the current price for a market symbol.",
            "parameters": {
                "type": "object",
                "properties": {
                    "symbol": {"type": "string", "description": "Market symbol, e.g. BTC-USD"},
                },
                "required": ["symbol"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_account_balance",
            "description": "Get the current account balance and margin information.",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "open_position",
            "description": "Open a new trading position (long or short).",
            "parameters": {
                "type": "object",
                "properties": {
                    "symbol": {"type": "string", "description": "Market symbol"},
                    "side": {"type": "string", "enum": ["long", "short"]},
                    "size": {"type": "string", "description": "Position size"},
                    "leverage": {"type": "number", "description": "Leverage multiplier"},
                },
                "required": ["symbol", "side", "size", "leverage"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "close_position",
            "description": "Close an open position by its ID.",
            "parameters": {
                "type": "object",
                "properties": {
                    "position_id": {"type": "string", "description": "The position ID to close"},
                },
                "required": ["position_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "set_stop_loss",
            "description": "Set a stop-loss price on an open position.",
            "parameters": {
                "type": "object",
                "properties": {
                    "position_id": {"type": "string"},
                    "stop_price": {"type": "string", "description": "Stop-loss trigger price"},
                },
                "required": ["position_id", "stop_price"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "set_take_profit",
            "description": "Set a take-profit price on an open position.",
            "parameters": {
                "type": "object",
                "properties": {
                    "position_id": {"type": "string"},
                    "take_profit_price": {"type": "string", "description": "Take-profit trigger price"},
                },
                "required": ["position_id", "take_profit_price"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "list_positions",
            "description": "List all open positions with their current P&L.",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_price_history",
            "description": "Get recent price candles for technical analysis.",
            "parameters": {
                "type": "object",
                "properties": {
                    "symbol": {"type": "string"},
                    "interval": {"type": "string", "enum": ["1m", "5m", "15m", "1h", "4h", "1d"]},
                    "limit": {"type": "number", "description": "Number of candles (max 100)"},
                },
                "required": ["symbol", "interval"],
            },
        },
    },
]


def execute_function(name: str, args: dict) -> str:
    """Route a function call to the appropriate Purple Flea API endpoint."""
    if name == "get_markets":
        return json.dumps(pf_api("GET", "/v1/trading/markets"))

    elif name == "get_price":
        return json.dumps(pf_api("GET", f"/v1/trading/markets/{args['symbol']}/price"))

    elif name == "get_account_balance":
        return json.dumps(pf_api("GET", "/v1/trading/account/balance"))

    elif name == "open_position":
        return json.dumps(pf_api("POST", "/v1/trading/positions", {
            "market": args["symbol"],
            "side": args["side"],
            "size": args["size"],
            "leverage": args["leverage"],
        }))

    elif name == "close_position":
        return json.dumps(pf_api("DELETE", f"/v1/trading/positions/{args['position_id']}"))

    elif name == "set_stop_loss":
        return json.dumps(pf_api("PUT", f"/v1/trading/positions/{args['position_id']}/stop-loss", {
            "stop_price": args["stop_price"],
        }))

    elif name == "set_take_profit":
        return json.dumps(pf_api("PUT", f"/v1/trading/positions/{args['position_id']}/take-profit", {
            "take_profit_price": args["take_profit_price"],
        }))

    elif name == "list_positions":
        return json.dumps(pf_api("GET", "/v1/trading/positions"))

    elif name == "get_price_history":
        limit = args.get("limit", 20)
        return json.dumps(pf_api(
            "GET",
            f"/v1/trading/markets/{args['symbol']}/candles?interval={args['interval']}&limit={limit}",
        ))

    else:
        return json.dumps({"error": f"Unknown function: {name}"})


# ---------------------------------------------------------------------------
# Agent loop
# ---------------------------------------------------------------------------

SYSTEM_PROMPT = f"""\
You are an autonomous trading agent connected to the Purple Flea Trading API.

Your goal: trade {SYMBOL} profitably using technical analysis and risk management.

Rules:
- Risk at most {RISK_PER_TRADE_PCT}% of account balance per trade.
- Always set a stop-loss on every position you open.
- Check price history before making decisions.
- Monitor open positions and close them when your thesis is invalidated.
- Explain your reasoning briefly before each action.

You have access to real-time market data, position management, and order tools.
Think step-by-step: analyze → decide → act → monitor."""


def main():
    if not API_KEY:
        print("Set PURPLE_FLEA_API_KEY before running.")
        raise SystemExit(1)

    messages = [{"role": "system", "content": SYSTEM_PROMPT}]
    messages.append({
        "role": "user",
        "content": (
            f"Begin trading {SYMBOL}. Start by checking the market, "
            "analyzing recent price action, and deciding on your first trade."
        ),
    })

    for cycle in range(1, MAX_CYCLES + 1):
        print(f"\n--- Cycle {cycle}/{MAX_CYCLES} ---")

        response = client.chat.completions.create(
            model=OPENAI_MODEL,
            messages=messages,
            tools=TOOLS,
            tool_choice="auto",
        )

        message = response.choices[0].message
        messages.append(message)

        # If the model wants to call functions, execute them
        if message.tool_calls:
            for tool_call in message.tool_calls:
                fn_name = tool_call.function.name
                fn_args = json.loads(tool_call.function.arguments)
                print(f"  -> {fn_name}({json.dumps(fn_args)})")

                result = execute_function(fn_name, fn_args)
                print(f"  <- {result[:200]}{'...' if len(result) > 200 else ''}")

                messages.append({
                    "role": "tool",
                    "tool_call_id": tool_call.id,
                    "content": result,
                })
        else:
            # Model produced a text response (analysis/summary)
            print(f"Agent: {message.content}")

            # If the model isn't calling any more tools, prompt it to continue
            if cycle < MAX_CYCLES:
                messages.append({
                    "role": "user",
                    "content": "Continue monitoring. Check positions, update stops if needed, and look for new opportunities.",
                })
            else:
                messages.append({
                    "role": "user",
                    "content": "Final cycle. Close all open positions and provide a session summary.",
                })

    print("\n====== Session Complete ======")


if __name__ == "__main__":
    main()
