"""
prepare_data.py -- clean the MSI 2026 tables and export the small CSVs the website loads.

Usage (from the project folder):
    python3 prepare_data.py
    python3 prepare_data.py --raw-dir raw --out-dir data

Inputs  (Kaggle: League of Legends MSI 2026):
    raw/msi_26_teams.csv       one row per team (11)
    raw/msi_26_champions.csv   one row per champion (104)
    raw/msi_2026_players.csv   one row per player per game (710 = 71 games x 10 players)

Outputs:
    data/teams.csv             team stats + win rate and rank comparison
    data/champions.csv         champion stats + contested tier
    data/team_champions.csv    which champions each team played (games, wins, K/D/A)
    data/exclusions.txt        what was dropped or assumed, and why
"""
import argparse
import sys
from pathlib import Path

import pandas as pd

# ---- Rules (change here, nothing else needs to move) -----------------------
TIER_HIGH = 30      # pick+ban rate >= 30  -> "High"
TIER_MEDIUM = 15    # pick+ban rate >= 15  -> "Medium", otherwise "Low"
MIN_GAMES = 5       # champions with fewer games are flagged low_sample (faded)
# The player table spells one team differently from the team table.
TEAM_ALIASES = {"LYON (2024 American Team)": "LYON"}
# -----------------------------------------------------------------------------

log = []


def note(msg):
    log.append(msg)
    print(msg)


def load(path):
    if not path.exists():
        sys.exit(f"Missing input file: {path}")
    df = pd.read_csv(path)
    # strip stray whitespace in text columns
    for col in df.columns:
        if not pd.api.types.is_numeric_dtype(df[col]):
            df[col] = df[col].str.strip()
    return df


def prepare_teams(raw):
    required = ["team", "games_played", "wins", "loses", "average_game_duration",
                "kills", "deaths", "kd", "combined_kills_per_minute",
                "gold_percent_rating"]
    missing = [c for c in required if c not in raw.columns]
    if missing:
        sys.exit(f"teams file is missing columns: {missing}")

    t = raw[required].copy()
    note(f"teams: read {len(t)} rows")

    # integrity checks
    assert t["team"].is_unique, "duplicate team names"
    bad = t[t["wins"] + t["loses"] != t["games_played"]]
    assert bad.empty, f"wins + losses != games_played for: {bad['team'].tolist()}"
    assert t[required[1:]].notna().all().all(), "unexpected missing values in team fields"

    t = t.rename(columns={
        "loses": "losses",
        "average_game_duration": "avg_game_duration_min",
        "combined_kills_per_minute": "kills_per_min",
    })
    note("teams: average_game_duration treated as decimal minutes "
         "(values like 30.9 and 34.7 cannot be mm.ss).")

    # win rate as a percent so it matches the champion table's 0-100 scale
    t["win_rate"] = (100 * t["wins"] / t["games_played"]).round(1)

    # rank comparison: 1 = best. rank_gap > 0 means the team ranks higher in
    # win rate than in kill/death ratio (won more than its kills suggest).
    t["kd_rank"] = t["kd"].rank(ascending=False, method="min").astype(int)
    t["win_rank"] = t["win_rate"].rank(ascending=False, method="min").astype(int)
    t["rank_gap"] = t["kd_rank"] - t["win_rank"]

    ordered = ["team", "games_played", "wins", "losses", "win_rate",
               "avg_game_duration_min", "kills", "deaths", "kd", "kills_per_min",
               "gold_percent_rating", "kd_rank", "win_rank", "rank_gap"]
    note(f"teams: kept {len(t)} rows, none dropped")
    return t[ordered].sort_values("team").reset_index(drop=True)


def tier_of(rate):
    if rate >= TIER_HIGH:
        return "High"
    if rate >= TIER_MEDIUM:
        return "Medium"
    return "Low"


def prepare_champions(raw):
    required = ["champion", "games_played", "kills", "deaths", "assists",
                "pick_rate", "ban_rate", "pick_ban_rate", "winrate",
                "counter_pickrate"]
    missing = [c for c in required if c not in raw.columns]
    if missing:
        sys.exit(f"champions file is missing columns: {missing}")

    c = raw[required].copy()
    note(f"champions: read {len(c)} rows")
    assert c["champion"].is_unique, "duplicate champion names"

    # drop champions with zero games (their rate fields are all missing)
    zero = c[c["games_played"] == 0]
    if len(zero):
        note(f"champions: dropped {len(zero)} with 0 games and missing rates: "
             + ", ".join(zero["champion"]))
    c = c[c["games_played"] > 0].copy()

    # remaining rows must be complete and on a 0-100 scale
    assert c[required[1:]].notna().all().all(), "unexpected missing values after dropping zero-game rows"
    for col in ["pick_rate", "ban_rate", "pick_ban_rate", "winrate"]:
        assert c[col].between(0, 100).all(), f"{col} outside 0-100"

    c = c.rename(columns={"winrate": "win_rate"})
    # some rates are long decimals in the source (e.g. 58.3333...); keep one decimal
    for col in ["pick_rate", "ban_rate", "pick_ban_rate", "win_rate", "counter_pickrate"]:
        c[col] = c[col].round(1)
    c["tier"] = c["pick_ban_rate"].apply(tier_of)
    c["low_sample"] = c["games_played"] < MIN_GAMES

    n_low = int(c["low_sample"].sum())
    note(f"champions: kept {len(c)} rows; {n_low} have fewer than {MIN_GAMES} games "
         "and are flagged low_sample (faded in the views, not removed)")
    note("champions: tiers -> " + ", ".join(
        f"{k}: {v}" for k, v in c["tier"].value_counts().reindex(["High", "Medium", "Low"]).items()))
    note("champions: win_rate is only counted in games where the champion was picked, "
         "so heavily banned champions can have noisy win rates")

    c = c.sort_values("pick_ban_rate", ascending=False).reset_index(drop=True)
    return c


def prepare_team_champions(raw, teams, champions):
    """Collapse the player-level table to one row per (team, champion)."""
    required = ["Team", "Champion", "Kills", "Deaths", "Assists", "PlayerWin"]
    missing = [c for c in required if c not in raw.columns]
    if missing:
        sys.exit(f"players file is missing columns: {missing}")

    p = raw[required].copy()
    note(f"players: read {len(p)} player-game rows")

    for old, new in TEAM_ALIASES.items():
        if (p["Team"] == old).any():
            note(f"players: renamed team '{old}' to '{new}' to match the team table")
    p["Team"] = p["Team"].replace(TEAM_ALIASES)

    unknown = set(p["Team"]) - set(teams["team"])
    absent = set(teams["team"]) - set(p["Team"])
    if unknown or absent:
        sys.exit(f"team names do not match the team table. Only in players: {sorted(unknown)}; missing from players: {sorted(absent)}")
    unknown_c = set(p["Champion"]) - set(champions["champion"])
    if unknown_c:
        sys.exit(f"champions in the players file but not in the champion table: {sorted(unknown_c)}")

    p["win"] = p["PlayerWin"].str.lower().map({"yes": 1, "no": 0})
    assert p["win"].notna().all(), "PlayerWin has values other than Yes/No"

    # integrity checks against the other two tables
    t = teams.set_index("team")
    rows = p.groupby("Team").size()
    assert (rows == 5 * t["games_played"].reindex(rows.index)).all(), "player rows != 5 x games_played for some team"
    wins = p.groupby("Team")["win"].sum() / 5
    assert (wins == t["wins"].reindex(wins.index)).all(), "team wins do not match the player table"
    picks = p.groupby("Champion").size()
    c = champions.set_index("champion")["games_played"].reindex(picks.index)
    assert (picks == c).all(), "champion game counts do not match the player table"
    ks = p.groupby("Team")[["Kills", "Deaths"]].sum()
    for col, tcol in [("Kills", "kills"), ("Deaths", "deaths")]:
        bad = ks[ks[col] != t[tcol].reindex(ks.index)]
        if len(bad):
            note(f"players: {col.lower()} differ from the team table for {', '.join(bad.index)}")
    note("players: team wins, game counts and per-champion pick counts match the other tables")

    tc = (p.groupby(["Team", "Champion"])
            .agg(games_played=("win", "size"), wins=("win", "sum"),
                 kills=("Kills", "sum"), deaths=("Deaths", "sum"), assists=("Assists", "sum"))
            .reset_index()
            .rename(columns={"Team": "team", "Champion": "champion"})
            .sort_values(["team", "games_played", "champion"], ascending=[True, False, True])
            .reset_index(drop=True))
    note(f"players: {len(tc)} team-champion pairs ("
         + ", ".join(f"{k}: {v}" for k, v in tc.groupby("team").size().items()) + ")")
    return tc


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--raw-dir", default="raw", type=Path)
    ap.add_argument("--out-dir", default="data", type=Path)
    args = ap.parse_args()

    teams = prepare_teams(load(args.raw_dir / "msi_26_teams.csv"))
    champs = prepare_champions(load(args.raw_dir / "msi_26_champions.csv"))
    team_champs = prepare_team_champions(load(args.raw_dir / "msi_2026_players.csv"), teams, champs)

    args.out_dir.mkdir(parents=True, exist_ok=True)
    teams.to_csv(args.out_dir / "teams.csv", index=False)
    champs.to_csv(args.out_dir / "champions.csv", index=False)
    team_champs.to_csv(args.out_dir / "team_champions.csv", index=False)
    (args.out_dir / "exclusions.txt").write_text("\n".join(log) + "\n")
    print(f"\nWrote {args.out_dir}/teams.csv, champions.csv, team_champions.csv, exclusions.txt")


if __name__ == "__main__":
    main()