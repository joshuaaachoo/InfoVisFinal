// summaries.js -- derived values and layout helpers shared by the views.
// Win rate and tiers are already written to the CSVs by prepare_data.py; this file
// checks them, derives the playstyle ranges and the treemap hierarchy, and holds the
// label-placement helper both scatterplots use.

// Treemap top level: win-rate bands, laid out left (high) to right (low). A band that would be
// too narrow to read (under 10% of the total area) is merged into its smaller neighbor, so the
// columns keep their left-to-right order but stay legible. Sets row.group and returns the groups.
function bandRows(rows) {
  const edges = [0, 25, 45, 55, 75, 100], cuts = [25, 45, 55.05, 75.05];
  let bands = edges.slice(0, -1).map((lo, i) => ({ lo, hi: edges[i + 1], total: 0, members: [] }));
  rows.forEach(r => {
    const b = bands[cuts.filter(c => r.win_rate >= c).length];
    b.members.push(r); b.total += r.rate;
  });
  bands = bands.filter(b => b.members.length);
  const all = d3.sum(bands, b => b.total);
  while (bands.length > 1) {
    const k = d3.leastIndex(bands, (p, q) => p.total - q.total);
    if (bands[k].total >= 0.1 * all) break;
    const j = k === 0 ? 1 : k === bands.length - 1 ? k - 1 : (bands[k - 1].total <= bands[k + 1].total ? k - 1 : k + 1);
    const [i0, i1] = [Math.min(j, k), Math.max(j, k)];
    bands.splice(i0, 2, { lo: bands[i0].lo, hi: bands[i1].hi, total: bands[i0].total + bands[i1].total, members: [...bands[i0].members, ...bands[i1].members] });
  }
  bands.reverse(); // highest win rate first, so it sits on the left
  const groups = bands.map(b => ({ name: `${b.lo}-${b.hi}`, label: `${b.lo}–${b.hi}%` }));
  bands.forEach((b, i) => b.members.forEach(r => { r.group = groups[i].name; }));
  return groups;
}

// Short team names for tight spaces (the strip plots); full names stay in tooltips and a key.
const SHORT = {
  "Bilibili Gaming": "BLG", "Deep Cross Gaming": "DCG", "G2 Esports": "G2", "Hanwha Life Esports": "HLE",
  "Karmine Corp": "KC", "Team Liquid": "TL", "Team Secret Whales": "TSW", "Top Esports": "TES"
};
export const shortName = t => SHORT[t] || (t.length <= 5 ? t : t.split(/\s+/).map(w => w[0]).join("").toUpperCase());

// Rank gap = K/D rank minus win-rate rank. Positive: the team ranks higher in win rate than in K/D.
export const gapText = g => (g > 0 ? `▲${g}` : g < 0 ? `▼${-g}` : "±0");
export const gapWords = g => (g === 0 ? "the same place in win rate as in K/D"
  : `${Math.abs(g)} place${Math.abs(g) === 1 ? "" : "s"} ${g > 0 ? "higher" : "lower"} in win rate than in K/D`);

export const isLowSample = (d, minGames) => d.games_played < minGames;

export function ordinal(n) {
  const s = ["th", "st", "nd", "rd"], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function buildModel({ teams, champions, teamChampions = [] }) {
  teams.forEach(t => {
    if (Math.abs(100 * t.wins / t.games_played - t.win_rate) > 0.1) {
      console.warn(`win_rate does not match wins / games_played for ${t.team}`);
    }
  });
  const stat = key => {
    const v = teams.map(t => t[key]);
    return { min: d3.min(v), max: d3.max(v), mean: d3.mean(v) };
  };
  const playstyle = { duration: stat("avg_game_duration_min"), kpm: stat("kills_per_min") };
  // team name -> Map(champion name -> that team's row: games_played, wins, ...)
  const byTeam = new Map();
  teamChampions.forEach(r => {
    if (!byTeam.has(r.team)) byTeam.set(r.team, new Map());
    byTeam.get(r.team).set(r.champion, r);
  });
  teams.forEach(t => { if (!byTeam.has(t.team)) console.warn(`no champion data for ${t.team}`); });
  return { teams, champions, playstyle, teamChampions: byTeam };
}

const round1 = v => Math.round(v * 10) / 10;
export const pct = v => `${round1(v)}%`;

// What the treemap and champion scatterplot draw. Every row has: champion, games_played,
// win_rate, rate (drives tile area and the scatterplot x-axis) and group.
//  - No team selected: tournament-wide stats for all champions (rate = pick+ban rate).
//  - Team selected: only that team's champions, with that team's own record (rate = the
//    share of the team's games in which the champion was played). Ban rates are not
//    available per team, so they are not used here.
export function championRows(model, team) {
  const key = team || "";
  model.contexts = model.contexts || new Map();
  if (model.contexts.has(key)) return model.contexts.get(key);
  let ctx;
  if (!team) {
    ctx = {
      mode: "global", team: null, key, rateTitle: "Pick+ban rate", banNote: "",
      rows: model.champions.map(d => ({ ...d, rate: d.pick_ban_rate, pick: d.pick_rate, ban: d.ban_rate })),
      treemapHint: "Columns run from higher win rates (left) to lower (right). Area = pick+ban rate. Color = win rate.",
      scatterHint: "Win rate vs. pick+ban rate. Size = games played.",
      isLow: (d, minGames) => d.games_played < minGames,
      lowNote: minGames => `dashed and faded = under ${minGames} games`,
      tip: d => `${d.champion}\nWin rate: ${pct(d.win_rate)}\nPick rate: ${pct(d.pick_rate)}, ban rate: ${pct(d.ban_rate)}, pick+ban: ${pct(d.pick_ban_rate)}\nGames picked: ${d.games_played}\nContest tier: ${d.tier}`
    };
  } else {
    const t = model.teams.find(d => d.team === team);
    const mine = model.teamChampions.get(team) || new Map();
    const all = new Map(model.champions.map(d => [d.champion, d]));
    ctx = {
      mode: "team", team, key, rateTitle: `Pick rate (share of ${team}'s games)`,
      banNote: "* ban rate is tournament-wide (bans are not tracked per team)",
      rows: [...mine.values()].map(r => ({
        champion: r.champion, games_played: r.games_played, wins: r.wins,
        win_rate: round1(100 * r.wins / r.games_played),
        rate: round1(100 * r.games_played / t.games_played),
        kills: r.kills, deaths: r.deaths, assists: r.assists, all: all.get(r.champion),
        pick: round1(100 * r.games_played / t.games_played), ban: all.get(r.champion).ban_rate
      })),
      treemapHint: `${team}'s champions only. Columns run from higher win rates (left) to lower (right). Area = share of its games the champion was played in. Color = ${team}'s win rate with it.`,
      scatterHint: `${team}'s champions only. Win rate vs. pick rate. Size = games played. Overlapping points are spread slightly.`,
      isLow: d => d.games_played < 2,
      lowNote: () => "dashed and faded = played only once",
      tip: d => `${d.champion} (${team})\nRecord: ${d.wins}-${d.games_played - d.wins} (${pct(d.win_rate)} win rate)\n` +
        `Pick rate: ${pct(d.rate)} of ${team}'s games, games picked: ${d.games_played}\nK/D/A: ${d.kills}/${d.deaths}/${d.assists}\n` +
        `Tournament-wide: ${pct(d.all.win_rate)} win rate, ${pct(d.all.ban_rate)} ban rate, ${pct(d.all.pick_ban_rate)} pick+ban`
    };
  }
  ctx.groups = bandRows(ctx.rows);
  model.contexts.set(key, ctx);
  return ctx;
}

// Greedy label placement. pts: [{id, x, y, r, text}], circles: [{id, x, y, r}] to avoid.
// Tries right, left, above, below and keeps the position with the fewest overlaps.
export function placeLabels(pts, circles, bounds, fs = 11) {
  const cw = fs * 0.56, placed = [];
  const hit = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  return pts.map(p => {
    const w = p.text.length * cw, g = p.r + 4;
    const opts = [
      { a: "start", x: p.x + g, y: p.y + fs / 3, b: [p.x + g, p.y - fs / 2, p.x + g + w, p.y + fs / 2] },
      { a: "end", x: p.x - g, y: p.y + fs / 3, b: [p.x - g - w, p.y - fs / 2, p.x - g, p.y + fs / 2] },
      { a: "middle", x: p.x, y: p.y - g, b: [p.x - w / 2, p.y - g - fs, p.x + w / 2, p.y - g + 2] },
      { a: "middle", x: p.x, y: p.y + g + fs, b: [p.x - w / 2, p.y + g, p.x + w / 2, p.y + g + fs + 2] }
    ].map(o => ({ ...o, box: { x0: o.b[0], y0: o.b[1], x1: o.b[2], y1: o.b[3] } }));
    const score = o => {
      let s = 0;
      if (o.box.x0 < bounds.x0 || o.box.x1 > bounds.x1 || o.box.y0 < bounds.y0 || o.box.y1 > bounds.y1) s += 100;
      placed.forEach(q => { if (hit(o.box, q)) s += 10; });
      circles.forEach(c => {
        if (c.id !== p.id && hit(o.box, { x0: c.x - c.r, x1: c.x + c.r, y0: c.y - c.r, y1: c.y + c.r })) s += 3;
      });
      return s;
    };
    const best = opts.reduce((m, o) => (score(o) < score(m) ? o : m));
    placed.push(best.box);
    return { ...p, x: best.x, y: best.y, anchor: best.a };
  });
}