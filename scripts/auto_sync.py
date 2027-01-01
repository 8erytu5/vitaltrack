#!/usr/bin/env python3
"""
VitalTrack Unified Auto-Sync (Garmin Connect Activity + Body Composition / Weight)
Pulls steps, active calories, total calories, resting HR, and weight/body fat %
from Garmin Connect into data/latest-sync.json for VitalTrack to auto-load.
"""

import argparse
import datetime
import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_FILE = ROOT / "data" / "latest-sync.json"


def sync_garmin(days: int):
    email = os.environ.get("GARMIN_EMAIL")
    password = os.environ.get("GARMIN_PASSWORD")
    if not email or not password:
        print("[Garmin] Skipped (set GARMIN_EMAIL and GARMIN_PASSWORD to enable).")
        return [], []

    try:
        from garminconnect import Garmin
    except ImportError:
        print("[Garmin] Missing package. Run: pip install garminconnect")
        return [], []

    print("[Garmin] Signing in to Garmin Connect...")
    client = Garmin(email, password)
    client.login()

    today = datetime.date.today()
    start_day = today - datetime.timedelta(days=days - 1)
    activity_results = []

    for offset in range(days):
        iso = (today - datetime.timedelta(days=offset)).isoformat()
        try:
            stats = client.get_stats(iso)
            activity_results.append({
                "date": iso,
                "steps": int(stats.get("totalSteps") or 0),
                "activeCalories": int(stats.get("activeKilocalories") or 0),
                "totalCalories": int(stats.get("totalKilocalories") or 0),
                "restingHr": stats.get("restingHeartRate"),
                "source": "Garmin Auto-Sync"
            })
        except Exception as exc:
            print(f"[Garmin] {iso} stats skipped ({exc})")

    # Pull Weight & Body Composition (from Garmin Connect / MiScale Exporter bridge)
    weigh_ins_by_date = {}
    try:
        bc = client.get_body_composition(start_day.isoformat(), today.isoformat())
        entries = (bc or {}).get("dateWeightList") or []
        for item in entries:
            iso = item.get("calendarDate")
            weight_g = item.get("weight")
            if not iso or not weight_g:
                continue
            weight_kg = round(float(weight_g) / 1000.0, 1)
            if 20 < weight_kg < 250:
                bf = item.get("bodyFat")
                muscle_g = item.get("muscleMass")
                weigh_ins_by_date[iso] = {
                    "date": iso,
                    "weightKg": weight_kg,
                    "bodyFatPct": round(float(bf), 1) if bf is not None else None,
                    "muscleKg": round(float(muscle_g) / 1000.0, 1) if muscle_g is not None else None,
                    "source": "Garmin / Scale Sync"
                }
    except Exception as exc:
        print(f"[Garmin] Body composition fetch skipped ({exc})")

    weigh_ins = sorted(weigh_ins_by_date.values(), key=lambda x: x["date"])
    print(f"[Garmin] Synced {len(activity_results)} activity days and {len(weigh_ins)} weigh-ins.")
    return list(reversed(activity_results)), weigh_ins


def main():
    parser = argparse.ArgumentParser(description="Sync Garmin Connect activity & scale weight for VitalTrack")
    parser.add_argument("--days", type=int, default=14, help="Days of history to sync (default: 14)")
    args = parser.parse_args()

    OUT_FILE.parent.mkdir(parents=True, exist_ok=True)
    existing = {}
    if OUT_FILE.exists():
        try:
            existing = json.loads(OUT_FILE.read_text(encoding="utf-8"))
        except Exception:
            existing = {}

    garmin_days, garmin_weighins = [], []
    try:
        garmin_days, garmin_weighins = sync_garmin(args.days)
    except Exception as exc:
        print(f"[Garmin] Sync error ({exc}).")

    payload = {
        "syncedAt": datetime.datetime.now().isoformat(),
        "weighIns": garmin_weighins if garmin_weighins else existing.get("weighIns", []),
        "garminDays": garmin_days if garmin_days else existing.get("garminDays", [])
    }

    OUT_FILE.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(f"\nUpdated {OUT_FILE}")


if __name__ == "__main__":
    main()
