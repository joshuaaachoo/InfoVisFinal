// playstyle.js -- two strip plots comparing teams on game length and kill pace.
// Every team is a labeled, clickable dot; clicking one selects that team, exactly like clicking it in the team scatterplot.
import { ordinal, placeLabels, shortName } from "./summaries.js";

const W = 600, H = 388, M = { l: 24, r: 24 };
const ROWS = [
  { key: "avg_game_duration_min", stat: "duration", title: "Average game length (min)", fmt: v => `${v.toFixed(1)} min`, word: "longest" },
  { key: "kills_per_min", stat: "kpm", title: "Combined kills per minute", fmt: v => v.toFixed(2), word: "highest" }
];

export function createPlaystyle(el, { teams, playstyle }, { onTeamSelect }) {
  const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${W} ${H}`)
    .attr("role", "group").attr("aria-label", "Playstyle strip plots: click a team to select it");

  const rows = ROWS.map((row, i) => {
    const s = playstyle[row.stat], pad = (s.max - s.min) * 0.08, y0 = 8 + i * 190;
    const x = d3.scaleLinear().domain([s.min - pad, s.max + pad]).range([M.l, W - M.r]);
    const g = svg.append("g").attr("transform", `translate(0,${y0})`);
    g.append("text").attr("class", "strip-title").attr("x", M.l).attr("y", 14).text(row.title);
    const note = g.append("text").attr("class", "strip-note").attr("x", W - M.r).attr("y", 14).attr("text-anchor", "end");
    g.append("g").attr("class", "axis").attr("transform", "translate(0,150)").call(d3.axisBottom(x).ticks(6));
    g.append("line").attr("class", "ref").attr("x1", x(s.mean)).attr("x2", x(s.mean)).attr("y1", 34).attr("y2", 140);
    g.append("text").attr("class", "note").attr("x", x(s.mean)).attr("y", 30).attr("text-anchor", "middle")
      .text(`average of all teams: ${row.fmt(s.mean)}`);

    const sorted = [...teams].sort((a, b) => a[row.key] - b[row.key]);
    const pts = sorted.map((d, j) => ({ id: d.team, x: x(d[row.key]), y: 92 + ((j % 3) - 1) * 16, r: 8, text: shortName(d.team) }));
    const labels = placeLabels(pts, pts, { x0: 4, x1: W - 4, y0: 40, y1: 146 });

    const select = (e, d) => onTeamSelect(d.team);
    const dots = g.append("g").selectAll("circle").data(sorted).join("circle")
      .attr("class", "pdot").attr("cx", (d, j) => pts[j].x).attr("cy", (d, j) => pts[j].y).attr("r", 6)
      .attr("tabindex", 0).attr("role", "button")
      .attr("aria-label", d => `${d.team}: ${row.fmt(d[row.key])}`)
      .on("click", select)
      .on("keydown", (e, d) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(e, d); } });
    dots.append("title").text(d => `${d.team}: ${row.fmt(d[row.key])}`);
    const text = g.append("g").selectAll("text").data(labels).join("text").attr("class", "label")
      .attr("x", d => d.x).attr("y", d => d.y).attr("text-anchor", d => d.anchor).text(d => d.text);
    return { row, dots, text, note };
  });

  // key for the short names
  const key = teams.filter(t => shortName(t.team) !== t.team).map(t => `${shortName(t.team)} = ${t.team}`).join(", ");
  d3.select(el).append("p").attr("class", "key").text(key);

  return {
    update(state) {
      const sel = teams.find(t => t.team === state.selectedTeam);
      rows.forEach(({ row, dots, text, note }) => {
        const isSel = d => sel && d.team === sel.team;
        dots.classed("selected", isSel).classed("dim", d => sel && !isSel(d)).attr("r", d => (isSel(d) ? 10 : 6));
        dots.filter(isSel).raise();
        text.classed("selected", d => sel && d.id === sel.team).classed("dim", d => sel && d.id !== sel.team);
        if (!sel) { note.text("Click a team to select it"); return; }
        const rank = teams.filter(t => t[row.key] > sel[row.key]).length + 1;
        note.text(`${sel.team}: ${row.fmt(sel[row.key])}, ${ordinal(rank)} ${row.word} of ${teams.length}`);
      });
    }
  };
}