// teamScatter.js -- win rate vs kill/death ratio, one point per team.
import { placeLabels, gapText, gapWords } from "./summaries.js";

const W = 600, H = 400, M = { t: 14, r: 24, b: 48, l: 52 };

export function createTeamScatter(el, { teams }, { onTeamSelect }) {
  const kd = d3.extent(teams, d => d.kd);
  const x = d3.scaleLinear().domain([Math.min(0.4, kd[0] - 0.05), Math.max(1.2, kd[1] + 0.1)]).range([M.l, W - M.r]);
  const y = d3.scaleLinear().domain([-6, 106]).range([H - M.b, M.t]);
  const r = d3.scaleSqrt().domain([0, d3.max(teams, d => d.games_played)]).range([0, 15]);

  const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${W} ${H}`)
    .attr("role", "group").attr("aria-label", "Team scatterplot: win rate versus kill/death ratio");

  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - M.b})`).call(d3.axisBottom(x).ticks(6));
  svg.append("g").attr("class", "axis").attr("transform", `translate(${M.l},0)`)
    .call(d3.axisLeft(y).tickValues(d3.range(0, 101, 20)).tickFormat(d => d + "%"));
  svg.append("text").attr("class", "axis-title").attr("x", (M.l + W - M.r) / 2).attr("y", H - 10).attr("text-anchor", "middle").text("Kill/death ratio");
  svg.append("text").attr("class", "axis-title").attr("transform", `translate(14,${(M.t + H - M.b) / 2}) rotate(-90)`).attr("text-anchor", "middle").text("Win rate");

  svg.append("line").attr("class", "ref").attr("x1", x(1)).attr("x2", x(1)).attr("y1", M.t).attr("y2", H - M.b);
  svg.append("line").attr("class", "ref").attr("x1", M.l).attr("x2", W - M.r).attr("y1", y(50)).attr("y2", y(50));
  // the two corners no team falls in carry the key for the rank-gap labels
  svg.append("text").attr("class", "note").attr("x", M.l + 6).attr("y", M.t + 12).text("▲n: ranks n places higher in win rate than in K/D");
  svg.append("text").attr("class", "note").attr("x", W - M.r - 6).attr("y", H - M.b - 8).attr("text-anchor", "end").text("▼n: ranks n places lower in win rate than in K/D");

  // size legend
  const lg = svg.append("g").attr("class", "size-legend");
  lg.append("text").attr("class", "note").attr("x", W - M.r - 175).attr("y", M.t + 20).text("Games:");
  [5, 10, 20].forEach((v, i) => {
    const cx = W - M.r - 120 + i * 46;
    lg.append("circle").attr("class", "dot legend-dot").attr("cx", cx).attr("cy", M.t + 16).attr("r", r(v));
    lg.append("text").attr("class", "note").attr("x", cx + r(v) + 3).attr("y", M.t + 20).text(v);
  });

  const rows = [...teams].sort((a, b) => b.games_played - a.games_played);
  const pts = rows.map(d => ({ id: d.team, x: x(d.kd), y: y(d.win_rate), r: r(d.games_played), text: `${d.team} ${gapText(d.rank_gap)}` }));
  const labels = placeLabels(pts, pts, { x0: M.l, x1: W - 4, y0: M.t, y1: H - M.b });

  const select = (e, d) => onTeamSelect(d.team);
  const dots = svg.append("g").selectAll("circle").data(rows).join("circle")
    .attr("class", "dot").attr("cx", d => x(d.kd)).attr("cy", d => y(d.win_rate)).attr("r", d => r(d.games_played))
    .attr("tabindex", 0).attr("role", "button")
    .attr("aria-label", d => `${d.team}: ${d.win_rate}% win rate, kill/death ${d.kd}, ${d.games_played} games, ${gapWords(d.rank_gap)}`)
    .on("click", select)
    .on("keydown", (e, d) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(e, d); } });
  dots.append("title").text(d =>
    `${d.team}\nWin rate: ${d.win_rate}% (rank ${d.win_rank})\nK/D: ${d.kd} (rank ${d.kd_rank})\nGames: ${d.games_played}`);

  const text = svg.append("g").selectAll("text").data(labels).join("text")
    .attr("class", "label").attr("x", d => d.x).attr("y", d => d.y).attr("text-anchor", d => d.anchor).text(d => d.text);

  return {
    update(state) {
      const sel = state.selectedTeam;
      dots.classed("selected", d => d.team === sel).classed("dim", d => sel && d.team !== sel);
      dots.filter(d => d.team === sel).raise();
      text.classed("selected", d => d.id === sel).classed("dim", d => sel && d.id !== sel);
    }
  };
}