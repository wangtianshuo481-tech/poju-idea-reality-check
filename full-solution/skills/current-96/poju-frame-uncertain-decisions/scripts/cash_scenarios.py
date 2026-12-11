"""Calculate conditional cash balances and a steady-state receipts threshold."""

import argparse
import json
from pathlib import Path
import sys


BASIS_POINTS = 10_000


def optional_integer(data, field, *, minimum=None, maximum=None):
    value = data.get(field)
    if value is None:
        return None
    if type(value) is not int:
        raise ValueError(f"{field} must be an integer or null")
    if minimum is not None and value < minimum:
        raise ValueError(f"{field} must be at least {minimum}")
    if maximum is not None and value > maximum:
        raise ValueError(f"{field} must be at most {maximum}")
    return value


def cash_path(scenario, opening_cash, cash_floor):
    if not isinstance(scenario, dict):
        raise ValueError("each scenario must be an object")
    name = scenario.get("name")
    if not isinstance(name, str) or not name.strip():
        raise ValueError("scenario name must be a nonempty string")
    entries = scenario.get("periods")
    if not isinstance(entries, list) or not entries:
        raise ValueError("scenario periods must be a nonempty list")

    balance = opening_cash
    missing_data = balance is None or cash_floor is None
    first_breach = None
    if not missing_data and balance < cash_floor:
        first_breach = 0

    results = []
    for period, entry in enumerate(entries, start=1):
        if not isinstance(entry, dict):
            raise ValueError(f"period {period} must be an object")
        receipts = optional_integer(entry, "receipts", minimum=0)
        outflows = optional_integer(entry, "outflows", minimum=0)
        net = None if receipts is None or outflows is None else receipts - outflows
        balance = None if balance is None or net is None else balance + net
        meets_floor = None
        if balance is not None and cash_floor is not None:
            meets_floor = balance >= cash_floor
            if not meets_floor and first_breach is None:
                first_breach = period
        else:
            missing_data = True
        results.append({
            "period": period,
            "net_cashflow": net,
            "ending_cash": balance,
            "meets_floor": meets_floor,
        })

    if first_breach is not None:
        status = "breach"
    elif missing_data:
        status = "indeterminate"
    else:
        status = "maintained_through_modeled_period"
    return {
        "name": name,
        "floor_test": status,
        "first_below_floor_period": first_breach,
        "periods": results,
    }


def steady_state(model):
    if not isinstance(model, dict):
        raise ValueError("steady_state must be an object")
    receipts = optional_integer(model, "receipts", minimum=0)
    rate = optional_integer(model, "contribution_bps", maximum=BASIS_POINTS)
    fixed = optional_integer(model, "fixed_outflows", minimum=0)

    net = None
    if receipts is not None and rate is not None and fixed is not None:
        net = receipts * rate // BASIS_POINTS - fixed
    minimum_receipts = None
    if rate is not None and rate > 0 and fixed is not None:
        minimum_receipts = (fixed * BASIS_POINTS + rate - 1) // rate
    return {"net_cashflow": net, "break_even_receipts": minimum_receipts}


def calculate(data):
    if not isinstance(data, dict):
        raise ValueError("input must be an object")
    currency = data.get("currency")
    if not isinstance(currency, str) or not currency.strip():
        raise ValueError("currency must be a nonempty string")
    opening_cash = optional_integer(data, "opening_cash")
    cash_floor = optional_integer(data, "cash_floor", minimum=0)
    scenarios = data.get("scenarios", [])
    if not isinstance(scenarios, list):
        raise ValueError("scenarios must be a list")

    paths = [cash_path(scenario, opening_cash, cash_floor) for scenario in scenarios]
    names = {path["name"] for path in paths}
    if len(names) != len(paths):
        raise ValueError("scenario names must be unique")

    model = data.get("steady_state")
    return {
        "currency": currency,
        "scenarios": paths,
        "steady_state": None if model is None else steady_state(model),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", nargs="?", type=Path, help="JSON file, or omit to read stdin")
    args = parser.parse_args()
    try:
        if args.input is None:
            data = json.load(sys.stdin)
        else:
            with args.input.open(encoding="utf-8") as source:
                data = json.load(source)
        result = calculate(data)
    except (OSError, ValueError) as error:
        parser.exit(2, f"cash_scenarios: {error}\n")
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
