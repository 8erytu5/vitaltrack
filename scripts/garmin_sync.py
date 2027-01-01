#!/usr/bin/env python3
"""
VitalTrack Garmin Connect Sync Helper
Fetches recent daily steps, active calories, total calories, and resting HR
from Garmin Connect and exports them to garmin-export.json for VitalTrack.

Setup:
  pip install garminconnect
Usage:
  python3 scripts/garmin_sync.py --days 14
"""

import argparse
import datetime
import getpass
import json
import os
import sys

try:
    from garminconnect import Garmin
except ImportError:
    print("Missing dependency. Install it with: pip install garminconnect")
    sys.exit(1)


def main():
    parser = argparse.ArgumentParser(description="Export Garmin Connect daily stats for VitalTrack")
    parser.add_argument("--days", type=int, default=14, help="Number of recent days to fetch (default: 14)")
    parser.add_argument("--out", default="garmin-export.json", help="Output JSON filename")
    parser.add_argument("--email", default=os.environ.get("GARMIN_EMAIL"), help="Garmin Connect email")
    args = parser.parse_args()

    email = args.email or input("Garmin Connect Email: ").strip()
    password = os.environ.get("GARMIN_PASSWORD") or getpass.getpass("Garmin Connect Password: ")

    print("Signing in to Garmin Connect...")
    client = Garmin(email, password)
    client.login()

    today = datetime.date.today()
    days_data = []

    for offset in range(args.days):
        day = today - datetime.timedelta(days=offset)
        iso = day.isoformat()
        try:
            stats = client.get_stats(iso)
            days_data.append({
                "date": iso,
                "steps": stats.get("totalSteps") or 0,
                "activeCalories": stats.get("activeKilocalories") or 0,
                "totalCalories": stats.get("totalKilocalories") or 0,
                "restingHr": stats.get("restingHeartRate")
            })
            print(f"  {iso}: {stats.get('totalSteps', 0)} steps | {stats.get('activeKilocalories', 0)} active kcal")
        except Exception as exc:
            print(f"  {iso}: skipped ({exc})")

    payload = {
        "exportedAt": datetime.datetime.now().isoformat(),
        "source": "garminconnect",
        "days": list(reversed(days_data))
    }

    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)

    print(f"\nSaved {len(days_data)} days to {args.out}.")
    print("Open VitalTrack -> Sync tab -> Import Garmin File and select this JSON file.")


if __name__ == "__main__":
    main()
