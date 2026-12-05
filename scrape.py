import requests, time, pandas as pd

API = "https://lol.fandom.com/api.php"
HEADERS = {
    "User-Agent": "msi-viz-project/0.1 (student project)",
    "Accept-Encoding": "gzip, deflate",
}
OVERVIEW = "2026 Mid-Season Invitational"

PLAYER_FIELDS = ",".join([
    "Team", "Link", "Role", "Champion",
    "Side", "Kills", "Deaths", "Assists", "PlayerWin",
])

def fetch_all(table, fields, where, page=500):
    rows, offset = [], 0
    while True:
        params = {
            "action": "cargoquery", "format": "json",
            "tables": table, "fields": fields, "where": where,
            "order_by": "DateTime_UTC", "limit": page, "offset": offset,
        }
        r = requests.get(API, params=params, headers=HEADERS, timeout=30)
        r.raise_for_status()
        data = r.json()
        if "error" in data:
            raise RuntimeError(data["error"])
        batch = [item["title"] for item in data["cargoquery"]]
        rows += batch
        if len(batch) < page:
            break
        offset += page
        time.sleep(1.5)
    return rows

where = f'OverviewPage="{OVERVIEW}"'

players = pd.DataFrame(fetch_all("ScoreboardPlayers", PLAYER_FIELDS, where))
print(len(players), "player rows")
players.to_csv("msi_2026_players.csv", index=False)