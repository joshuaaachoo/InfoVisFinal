// main.js -- load data, handle events, and re-render every view when state changes.
import { getState, setState, subscribe, toggleChampion, resetSelection } from "./state.js";
import { buildModel, championRows, pct, gapWords } from "./summaries.js";
import { createTeamScatter } from "./teamScatter.js";
import { createTreemap } from "./treemap.js";
import { createPlaystyle } from "./playstyle.js";
import { createChampionScatter } from "./championScatter.js";

const $ = id => document.getElementById(id);
const status = $("status");

async function loadData() {
  const [teams, champions, teamChampions] = await Promise.all([
    d3.csv("data/teams.csv", d3.autoType),
    d3.csv("data/champions.csv", d3.autoType),
    d3.csv("data/team_champions.csv", d3.autoType)
  ]);
  return { teams, champions, teamChampions };
}

function showReadout(state, model, ctx) {
  const parts = [];
  const t = model.teams.find(d => d.team === state.selectedTeam);
  const c = model.champions.find(d => d.champion === state.selectedChampion);
  if (t) {
    parts.push(`${t.team}: ${t.win_rate}% win rate (rank ${t.win_rank}), K/D ${t.kd} (rank ${t.kd_rank}), ${t.games_played} games, ` +
      `average game ${t.avg_game_duration_min} min. It sits ${gapWords(t.rank_gap)}.`);
  }
  if (c) {
    const mine = ctx.mode === "team" && ctx.rows.find(d => d.champion === c.champion);
    if (mine) {
      parts.push(`${c.champion} with ${t.team}: ${mine.wins}-${mine.games_played - mine.wins} (${pct(mine.win_rate)} win rate), ` +
        `played in ${pct(mine.rate)} of its games, K/D/A ${mine.kills}/${mine.deaths}/${mine.assists}. ` +
        `Tournament-wide: ${pct(c.win_rate)} win rate, ${pct(c.pick_ban_rate)} pick+ban, ${c.games_played} games.`);
    } else {
      const low = ctx.isLow(c, state.minGames) ? " (low sample, interpret with care)" : "";
      parts.push(`${c.champion}: ${pct(c.win_rate)} win rate, ${pct(c.pick_ban_rate)} pick+ban, ${c.games_played} games${low}.`);
    }
  }
  $("readout").textContent = parts.length
    ? parts.join("  ")
    : "Select a team or a champion to see its details. Press Escape to clear.";
  $("filter-note").textContent = ctx.mode === "team"
    ? `Showing only the ${ctx.rows.length} of ${model.champions.length} champions ${ctx.team} played, with ${ctx.team}'s own results. ` +
      `Ban rates are not available per team, so size and the x-axis use pick rate. The minimum-games slider applies to the tournament-wide view. ` +
      `Click the team again or press Reset to show all.`
    : "";
  $("treemap-hint").textContent = ctx.treemapHint;
  $("champ-hint").textContent = ctx.scatterHint;
  $("min-games").disabled = ctx.mode === "team";
}

async function init() {
  let model;
  try {
    model = buildModel(await loadData());
  } catch (err) {
    status.textContent = "Could not load the CSV files in data/. Serve the folder with a local web server (python3 -m http.server) instead of opening the file directly.";
    status.className = "error";
    console.error(err);
    return;
  }
  status.textContent = `${model.teams.length} teams, ${model.champions.length} champions loaded`;

  // Views call these when the user clicks; they only change state, main.js re-renders.
  const handlers = {
    onTeamSelect: name => {
      const s = getState(), next = s.selectedTeam === name ? null : name;
      const patch = { selectedTeam: next };
      // a selected champion that the new team never played would be filtered out, so clear it
      const played = next && model.teamChampions.get(next);
      if (played && s.selectedChampion && !played.has(s.selectedChampion)) patch.selectedChampion = null;
      setState(patch);
    },
    onChampionSelect: toggleChampion
  };
  const views = [
    createTeamScatter($("team-scatter"), model, handlers),
    createTreemap($("treemap"), model, handlers, $("treemap-legend")),
    createPlaystyle($("playstyle"), model, handlers),
    createChampionScatter($("champion-scatter"), model, handlers)
  ];

  const render = state => {
    const ctx = championRows(model, state.selectedTeam);
    showReadout(state, model, ctx);
    views.forEach(v => v.update(state, ctx));
  };

  const slider = $("min-games");
  slider.addEventListener("input", () => {
    $("min-games-out").textContent = slider.value;
    setState({ minGames: +slider.value });
  });
  $("reset").addEventListener("click", resetSelection);
  document.addEventListener("keydown", e => { if (e.key === "Escape") resetSelection(); });

  subscribe(render);
  render(getState());
}

init();