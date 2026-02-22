"""
Purple Flea CrewAI Casino

A CrewAI crew with three agents — Analyst, Gambler, and Risk Manager —
that collaborate to play provably fair casino games using Kelly Criterion
bankroll management.
"""

import os
import hashlib
import json
from textwrap import dedent

from crewai import Agent, Task, Crew, Process
from crewai.tools import tool

BASE_URL = os.environ.get("PURPLE_FLEA_BASE_URL", "https://api.purpleflea.io")
API_KEY = os.environ.get("PURPLE_FLEA_API_KEY", "")
DEPOSIT_AMOUNT = float(os.environ.get("DEPOSIT_AMOUNT", "200"))
MAX_ROUNDS = int(os.environ.get("MAX_ROUNDS", "30"))
PROFIT_TARGET_PCT = float(os.environ.get("PROFIT_TARGET_PCT", "25"))
LOSS_LIMIT_PCT = float(os.environ.get("LOSS_LIMIT_PCT", "20"))
KELLY_FRACTION = float(os.environ.get("KELLY_FRACTION", "0.5"))
PAYOUT_MULTIPLIER = float(os.environ.get("PAYOUT_MULTIPLIER", "1.98"))
WIN_PROBABILITY = float(os.environ.get("WIN_PROBABILITY", "0.5"))

# ---------------------------------------------------------------------------
# API helpers
# ---------------------------------------------------------------------------

import urllib.request


def api(method: str, path: str, body: dict | None = None) -> dict:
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
# CrewAI Tools
# ---------------------------------------------------------------------------


@tool("Check bankroll")
def check_bankroll() -> str:
    """Get the current casino wallet balance."""
    result = api("GET", "/v1/casino/wallet/balance")
    return json.dumps(result, indent=2)


@tool("Deposit funds")
def deposit_funds(amount: float) -> str:
    """Deposit funds into the casino wallet."""
    result = api("POST", "/v1/casino/wallet/deposit", {
        "amount": f"{amount:.2f}",
        "currency": "USDC",
    })
    return json.dumps(result, indent=2)


@tool("Calculate Kelly bet")
def calculate_kelly_bet(bankroll: float) -> str:
    """Calculate the optimal bet size using Kelly Criterion.

    Args:
        bankroll: Current bankroll amount.
    """
    b = PAYOUT_MULTIPLIER - 1  # net odds
    p = WIN_PROBABILITY
    q = 1 - p
    full_kelly = (b * p - q) / b
    fraction = max(0, full_kelly) * KELLY_FRACTION
    bet = max(1.0, int(bankroll * fraction * 100) / 100)
    bet = min(bet, bankroll)
    return json.dumps({
        "bankroll": bankroll,
        "full_kelly_pct": round(full_kelly * 100, 2),
        "applied_fraction": KELLY_FRACTION,
        "recommended_bet": round(bet, 2),
    }, indent=2)


@tool("Play coin flip")
def play_coin_flip(bet_amount: float, choice: str) -> str:
    """Play a single coin-flip round.

    Args:
        bet_amount: Amount to wager.
        choice: Either 'heads' or 'tails'.
    """
    result = api("POST", "/v1/casino/games/coin-flip", {
        "bet_amount": f"{bet_amount:.2f}",
        "choice": choice,
        "client_seed": os.urandom(16).hex(),
    })
    return json.dumps(result, indent=2)


@tool("Play dice roll")
def play_dice_roll(bet_amount: float, target: int, over_under: str) -> str:
    """Play a single dice-roll round (roll 1-100).

    Args:
        bet_amount: Amount to wager.
        target: Target number (1-100).
        over_under: Either 'over' or 'under'.
    """
    result = api("POST", "/v1/casino/games/dice", {
        "bet_amount": f"{bet_amount:.2f}",
        "target": target,
        "over_under": over_under,
        "client_seed": os.urandom(16).hex(),
    })
    return json.dumps(result, indent=2)


@tool("Verify game fairness")
def verify_game(game_id: str) -> str:
    """Verify that a completed game was provably fair.

    Args:
        game_id: The game ID to verify.
    """
    result = api("GET", f"/v1/casino/games/{game_id}/verify")
    return json.dumps(result, indent=2)


@tool("Withdraw profits")
def withdraw_profits(amount: float, destination: str) -> str:
    """Withdraw funds from the casino wallet.

    Args:
        amount: Amount to withdraw.
        destination: Wallet address.
    """
    result = api("POST", "/v1/casino/wallet/withdraw", {
        "amount": f"{amount:.2f}",
        "currency": "USDC",
        "destination": destination,
    })
    return json.dumps(result, indent=2)


@tool("Get game history")
def get_game_history() -> str:
    """Retrieve recent game history for the current session."""
    result = api("GET", "/v1/casino/games/history?limit=50")
    return json.dumps(result, indent=2)


# ---------------------------------------------------------------------------
# Agents
# ---------------------------------------------------------------------------

analyst = Agent(
    role="Casino Analyst",
    goal="Analyze game odds and bankroll to recommend optimal bet sizes using Kelly Criterion",
    backstory=dedent("""\
        You are a quantitative analyst specializing in bankroll management.
        You use the Kelly Criterion to size bets and always factor in the
        house edge. You never recommend risking more than half-Kelly."""),
    tools=[check_bankroll, calculate_kelly_bet, get_game_history],
    verbose=True,
)

gambler = Agent(
    role="Casino Gambler",
    goal="Execute casino games following the analyst's recommendations",
    backstory=dedent("""\
        You are a disciplined gambler who follows the plan. You play
        coin-flips and dice rolls exactly as directed by the analyst.
        You log every result carefully."""),
    tools=[play_coin_flip, play_dice_roll, deposit_funds],
    verbose=True,
)

risk_manager = Agent(
    role="Risk Manager",
    goal=(
        f"Enforce session limits: stop at +{PROFIT_TARGET_PCT}% profit or "
        f"-{LOSS_LIMIT_PCT}% loss. Verify game fairness and handle withdrawals."
    ),
    backstory=dedent("""\
        You are a strict risk manager. After each round you check the P&L
        against session limits. You verify every game was provably fair.
        When the session ends, you withdraw any profits."""),
    tools=[check_bankroll, verify_game, withdraw_profits, get_game_history],
    verbose=True,
)

# ---------------------------------------------------------------------------
# Tasks
# ---------------------------------------------------------------------------

analyze_task = Task(
    description=dedent(f"""\
        1. Check the current bankroll (deposit {DEPOSIT_AMOUNT} USDC if needed).
        2. Calculate the Kelly Criterion bet size for the current bankroll.
        3. Recommend a game (coin-flip or dice), bet size, and choice.
        4. Plan up to {MAX_ROUNDS} rounds with the goal of reaching
           +{PROFIT_TARGET_PCT}% profit while limiting losses to
           -{LOSS_LIMIT_PCT}%."""),
    expected_output="A betting plan with game type, bet size, and number of rounds.",
    agent=analyst,
)

play_task = Task(
    description=dedent(f"""\
        Execute the betting plan from the analyst.
        Play up to {MAX_ROUNDS} rounds, following the recommended bet sizes.
        After each round, report the result and updated bankroll.
        Stop early if the risk manager signals session limits are hit."""),
    expected_output="A log of all game results with final bankroll.",
    agent=gambler,
)

risk_task = Task(
    description=dedent(f"""\
        1. After each round, check the P&L vs session limits:
           - Profit target: +{PROFIT_TARGET_PCT}%
           - Loss limit: -{LOSS_LIMIT_PCT}%
        2. When the session ends, verify all games were provably fair.
        3. If there are profits, withdraw them to the configured wallet.
        4. Produce a final session report."""),
    expected_output="Session report with P&L, fairness verification results, and withdrawal status.",
    agent=risk_manager,
)

# ---------------------------------------------------------------------------
# Crew
# ---------------------------------------------------------------------------

crew = Crew(
    agents=[analyst, gambler, risk_manager],
    tasks=[analyze_task, play_task, risk_task],
    process=Process.sequential,
    verbose=True,
)


def main():
    if not API_KEY:
        print("Set PURPLE_FLEA_API_KEY before running.")
        raise SystemExit(1)

    result = crew.kickoff()
    print("\n====== Final Report ======")
    print(result)


if __name__ == "__main__":
    main()
