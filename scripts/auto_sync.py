#!/usr/bin/env python3
"""
VitalTrack Unified Auto-Sync (Xiaomi Home Cloud + Garmin Connect)
Pulls recent weigh-ins from Xiaomi Home (Mi Home / S400) and daily steps/calories
from Garmin Connect, writing them to data/latest-sync.json for VitalTrack to auto-load.

Install dependencies:
  pip install garminconnect micloud

Environment variables (for hands-free cron or GitHub Actions):
  GARMIN_EMAIL, GARMIN_PASSWORD
  XIAOMI_EMAIL, XIAOMI_PASSWORD, XIAOMI_REGION (e.g. "de", "sg", "us", "cn", "ru")

Usage:
  python3 scripts/auto_sync.py --days 14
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
        return []

    try:
        from garminconnect import Garmin
    except ImportError:
        print("[Garmin] Missing package. Run: pip install garminconnect")
        return []

    print("[Garmin] Signing in to Garmin Connect...")
    client = Garmin(email, password)
    client.login()

    today = datetime.date.today()
    results = []
    for offset in range(days):
        iso = (today - datetime.timedelta(days=offset)).isoformat()
        try:
            stats = client.get_stats(iso)
            results.append({
                "date": iso,
                "steps": int(stats.get("totalSteps") or 0),
                "activeCalories": int(stats.get("activeKilocalories") or 0),
                "totalCalories": int(stats.get("totalKilocalories") or 0),
                "restingHr": stats.get("restingHeartRate"),
                "source": "Garmin Auto-Sync"
            })
        except Exception as exc:
            print(f"[Garmin] {iso}: skipped ({exc})")

    print(f"[Garmin] Synced {len(results)} days.")
    return list(reversed(results))


def sync_xiaomi_home(days: int):
    email = os.environ.get("XIAOMI_EMAIL")
    password = os.environ.get("XIAOMI_PASSWORD")
    region = os.environ.get("XIAOMI_REGION", "sg")
    if not email or not password:
        print("[Xiaomi Home] Skipped (set XIAOMI_EMAIL and XIAOMI_PASSWORD to enable).")
        return []

    try:
        from micloud import MiCloud
    except ImportError:
        print("[Xiaomi Home] Missing package. Run: pip install micloud")
        return []

    print(f"[Xiaomi Home] Signing in (region={region})...")
    mc = MiCloud(email, password)
    if not mc.login():
        print("[Xiaomi Home] Login failed. Check credentials/region or 2FA.")
        return []

    # Discover scale device in Xiaomi Home
    devices = mc.get_devices(country=region) or []
    scale_dids = [
        d["did"] for d in devices
        if any(k in str(d.get("model", "")).lower() for k in ("scale", "yunmai", "s400", "body"))
    ]
    if not scale_dids:
        print("[Xiaomi Home] No scale device found in account. Devices seen:", [d.get("model") for d in devices])
        return []

    now_ts = int(datetime.datetime.now().timestamp())
    start_ts = now_ts - days * 86400
    weigh_ins_by_date = {}

    for did in scale_dids:
        # Query Xiaomi Home Cloud user_data / device log for scale measurements
        payload = json.dumps({
            "did": did,
            "key": "prop.weight",
            "type": "prop",
            "time_start": start_ts,
            "time_end": now_ts,
            "limit": 100
        })
        try:
            raw = mc.request_country("/user/get_user_device_data", {"data": payload}, country=region)
            parsed = json.loads(raw) if isinstance(raw, str) else raw
            for item in (parsed.get("result") or []):
                ts = item.get("time")
                if not ts:
                    continue
                iso = datetime.date.fromtimestamp(int(ts)).isoformat()
                val = item.get("value")
                data = json.loads(val) if isinstance(val, str) and val.startswith("{") else {"weight": val}
                weight = float(data.get("weight") or 0)
                if 20 < weight < 250:
                    weigh_ins_by_date[iso] = {
                        "date": iso,
                        "weightKg": round(weight, 1),
                        "bodyFatPct": round(float(data["fat_rate"]), 1) if data.get("fat_rate") else None,
                        "muscleKg": round(float(data["muscle"]), 1) if data.get("muscle") else None,
                        "source": "Xiaomi Home Cloud"
                    }
        except Exception as exc:
            print(f"[Xiaomi Home] Device {did} query error: {exc}")

    results = sorted(weigh_ins_by_date.values(), key=lambda x: x["date"])
    print(f"[Xiaomi Home] Synced {len(results)} weigh-ins.")
    return results


def main():
    parser = argparse.ArgumentParser(description="Sync Xiaomi Home scale + Garmin Connect for VitalTrack")
    parser.add_argument("--days", type=int, default=14, help="Days of history to sync (default: 14)")
    args = parser.parse_args()

    OUT_FILE.parent.mkdir(parents=True, exist_ok=True)
    existing = {}
    if OUT_FILE.exists():
        try:
            existing = json.loads(OUT_FILE.read_text(encoding="utf-8"))
        except Exception:
            existing = {}

    garmin_days = sync_garmin(args.days)
    xiaomi_weighins = sync_xiaomi_home(args.days)

    payload = {
        "syncedAt": datetime.datetime.now().isoformat(),
        "weighIns": xiaomi_weighins if xiaomi_weighins else existing.get("weighIns", []),
        "garminDays": garmin_days if garmin_days else existing.get("garminDays", [])
    }

    OUT_FILE.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(f"\nUpdated {OUT_FILE}")


if __name__ == "__main__":
    main()
