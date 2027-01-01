#!/usr/bin/env python3
"""
VitalTrack Unified Auto-Sync (Xiaomi Scale S400 Cloud + Garmin Connect)
- Garmin Connect: daily steps, active calories, total calories, resting HR, and weight/BF%
- Xiaomi Scale S400: cloud weigh-ins (weight, body fat %, muscle mass) via `xiaomi-s400` session token
"""

import argparse
import datetime
import json
import os
import subprocess
import tempfile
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
    token_dir = Path.home() / ".garminconnect"
    token_dir.mkdir(parents=True, exist_ok=True)
    client = Garmin(email, password)
    logged_in = False
    if any(token_dir.iterdir()):
        try:
            client.login(str(token_dir))
            logged_in = True
            print("[Garmin] Resumed cached OAuth session.")
        except Exception:
            print("[Garmin] Cached session expired; performing fresh login...")
    if not logged_in:
        client = Garmin(email, password)
        client.login()
        # Save tokens safely across garminconnect versions
        try:
            dumper = getattr(client, "garth", None) or getattr(client, "client", None)
            if dumper and hasattr(dumper, "dump"):
                dumper.dump(str(token_dir))
                print("[Garmin] Cached OAuth session.")
        except Exception:
            pass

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
                    "source": "Garmin Scale Sync"
                }
    except Exception as exc:
        print(f"[Garmin] Body composition fetch skipped ({exc})")

    weigh_ins = sorted(weigh_ins_by_date.values(), key=lambda x: x["date"])
    print(f"[Garmin] Synced {len(activity_results)} activity days and {len(weigh_ins)} weigh-ins.")
    return list(reversed(activity_results)), weigh_ins


def _parse_iso_date(raw):
    if not raw:
        return None
    s = str(raw).strip()
    if len(s) >= 10 and s[4] == "-" and s[7] == "-":
        return s[:10]
    try:
        if s.isdigit():
            ts = int(s)
            if ts > 1e12:
                ts //= 1000
            return datetime.date.fromtimestamp(ts).isoformat()
    except Exception:
        pass
    return None


def sync_xiaomi_s400(days: int):
    session_raw = os.environ.get("XIAOMI_S400_SESSION", "").strip()
    if not session_raw:
        print("[Xiaomi S400] Skipped (set XIAOMI_S400_SESSION secret to enable).")
        return []

    config_dir = Path.home() / ".config" / "xiaomi-s400"
    config_dir.mkdir(parents=True, exist_ok=True)
    session_file = config_dir / "session.json"
    session_file.write_text(session_raw, encoding="utf-8")
    try:
        os.chmod(session_file, 0o600)
    except Exception:
        pass

    print("[Xiaomi S400] Pulling scale measurements from Xiaomi Home Cloud...")
    pref_region = os.environ.get("XIAOMI_REGION", "sg").strip() or "sg"
    regions_to_try = []
    for r in (pref_region, "sg", "de", "us", "cn"):
        if r not in regions_to_try:
            regions_to_try.append(r)

    raw_json = None
    last_err = ""
    for reg in regions_to_try:
        cmd = ["xiaomi-s400", "--session", str(session_file), "--region", reg, "measurements"]
        proc = subprocess.run(cmd, capture_output=True, text=True)
        out = proc.stdout.strip()
        if proc.returncode == 0 and out.startswith(("{", "[")):
            parsed_check = json.loads(out)
            recs = parsed_check if isinstance(parsed_check, list) else (parsed_check.get("measurements") or [])
            print(f"[Xiaomi S400] Region '{reg}' succeeded ({len(recs)} records).")
            if recs:
                raw_json = out
                break
            elif raw_json is None:
                raw_json = out
        else:
            last_err = (proc.stderr or proc.stdout or "").strip()
            print(f"[Xiaomi S400] Region '{reg}' returned code {proc.returncode}: {last_err[:300]}")

    if not raw_json:
        print(f"[Xiaomi S400] Could not fetch JSON. Last error: {last_err}")
        return []

    def _flatten(obj, prefix=""):
        flat = {}
        if isinstance(obj, dict):
            for k, v in obj.items():
                key = f"{prefix}.{k}" if prefix else str(k)
                if isinstance(v, dict):
                    flat.update(_flatten(v, key))
                else:
                    flat[key.lower()] = v
        return flat

    def _find_val(flat, exact_keys, contains_keys=(), exclude_keys=()):
        for ek in exact_keys:
            if ek in flat and flat[ek] is not None:
                return flat[ek]
        for k, v in flat.items():
            if v is None:
                continue
            if any(ex in k for ex in exclude_keys):
                continue
            if any(ck in k for ck in contains_keys):
                return v
        return None

    data = json.loads(raw_json)
    records = data if isinstance(data, list) else (data.get("measurements") or data.get("records") or data.get("data") or [])
    if records and isinstance(records[0], dict):
        print("[Xiaomi S400] Sample record keys:", list(_flatten(records[0]).keys()))

    by_date = {}
    for rec in records:
        if not isinstance(rec, dict):
            continue
        flat = _flatten(rec)
        raw_dt = _find_val(
            flat,
            exact_keys=("date", "timestamp", "measured_at", "measured_at_utc", "recorded_at", "time", "datetime"),
            contains_keys=("measured_at", "recorded_at", "timestamp", "datetime", "date", "time")
        )
        iso = _parse_iso_date(raw_dt)
        weight = _find_val(
            flat,
            exact_keys=("weight_kg", "weight", "weightkg", "metrics.weight_kg", "metrics.weight"),
            contains_keys=("weight",),
            exclude_keys=("ideal", "standard", "control", "target", "bone", "water", "muscle", "fat", "lean")
        )
        if not iso or weight is None:
            continue
        try:
            w_val = round(float(weight), 1)
        except Exception:
            continue
        if not (20 < w_val < 250):
            continue

        bf = _find_val(
            flat,
            exact_keys=("body_composition.fat_percent", "body_fat_pct", "body_fat_percentage", "body_fat", "fat_pct", "fat_rate"),
            contains_keys=("fat_percent", "body_fat", "fat_pct", "fat_rate"),
            exclude_keys=("visceral", "subcutaneous", "free", "mass", "kg", "control")
        )
        muscle = _find_val(
            flat,
            exact_keys=("body_composition.muscle_mass_kg", "muscle_mass_kg", "muscle_kg", "muscle_mass", "muscle"),
            contains_keys=("muscle_mass", "muscle_kg"),
            exclude_keys=("rate", "pct", "percent", "control")
        )
        bf_val = None
        if bf is not None:
            try:
                f = float(bf)
                if 2 < f < 70:
                    bf_val = round(f, 1)
            except Exception:
                pass

        # Fallback: compute exact Xiaomi S400 Body Fat % from 50kHz impedance_ohm if fat_percent is null
        if bf_val is None:
            imp = flat.get("impedance_ohm") or flat.get("impedance_low_ohm")
            if imp is not None:
                try:
                    z50 = float(imp)
                    if 100 < z50 < 2000:
                        h_cm = float(os.environ.get("USER_HEIGHT_CM", "175"))
                        age = float(os.environ.get("USER_AGE", "30"))
                        sex = os.environ.get("USER_SEX", "male").lower()
                        c = [-0.3332, 0.7509, 0.0196, 0.0072, 22.7193] if sex == "female" else [-0.3315, 0.6216, 0.0183, 0.0085, 22.554]
                        raw_bf = 100.0 * (c[0] * h_cm + c[1] * w_val + c[2] * age + c[3] * z50 + c[4]) / w_val
                        if 4 < raw_bf < 65:
                            bf_val = round(raw_bf, 1)
                except Exception:
                    pass
        muscle_val = None
        if muscle is not None:
            try:
                m = float(muscle)
                if 10 < m < 120:
                    muscle_val = round(m, 1)
            except Exception:
                pass

        by_date[iso] = {
            "date": iso,
            "weightKg": w_val,
            "bodyFatPct": bf_val,
            "muscleKg": muscle_val,
            "source": "Xiaomi S400 Cloud"
        }

    results = sorted(by_date.values(), key=lambda x: x["date"])
    print(f"[Xiaomi S400] Synced {len(results)} weigh-ins.")
    return results


def main():
    parser = argparse.ArgumentParser(description="Sync Xiaomi S400 & Garmin Connect for VitalTrack")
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
        print(f"[Garmin] Sync error ({exc}). Continuing...")

    s400_weighins = []
    try:
        s400_weighins = sync_xiaomi_s400(args.days)
    except Exception as exc:
        print(f"[Xiaomi S400] Sync error ({exc}). Continuing...")

    # Merge weigh-ins (Xiaomi S400 takes precedence over Garmin for same date)
    merged_weighins = {w["date"]: w for w in existing.get("weighIns", [])}
    for w in garmin_weighins:
        merged_weighins[w["date"]] = w
    for w in s400_weighins:
        merged_weighins[w["date"]] = w

    payload = {
        "syncedAt": datetime.datetime.now().isoformat(),
        "weighIns": sorted(merged_weighins.values(), key=lambda x: x["date"]),
        "garminDays": garmin_days if garmin_days else existing.get("garminDays", [])
    }

    OUT_FILE.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(f"\nUpdated {OUT_FILE}")


if __name__ == "__main__":
    main()
