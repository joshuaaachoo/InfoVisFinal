// championScatter.js -- win rate vs ctx.rate, one point per champion.
// ctx comes from championRows(): tournament-wide, or only the selected team's champions with the
// team's own results. The plot is rebuilt when the team changes. In team mode many champions
// share the same few (rate, win rate) values, so points are nudged apart with a small collision
// simulation; the tooltip always shows the true values.
import { pct, placeLabels } from "./summaries.js";

const W = 600, H = 320, M = { t: 12, r: 20, b: 44, l: 52 };

function relax(rows, x, y, r) {
  const nodes = rows.map(d => ({ tx: x(d.rate), ty: y(d.win_rate), x: x(d.rate), y: y(d.win_rate), r: r(d.games_played) }));
  const sim = d3.forceSimulation(nodes)
    .force("x", d3.forceX(n => n.tx).strength(0.12)).force("y", d3.forceY(n => n.ty).strength(0.12))
    .force("collide", d3.forceCollide(n => n.r + 1)).stop();
  for (let i = 0; i < 200; i++) {
    sim.tick();
    nodes.forEach(n => {
      n.x = Math.max(M.l + n.r, Math.min(W - M.r - n.r, n.x));
      n.y = Math.max(M.t + n.r, Math.min(H - M.b - n.r, n.y));
    });
  }
  return nodes;
}

export function createChampionScatter(el, model, { onChampionSelect }) {
  const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${W} ${H}`)
    .attr("role", "group").attr("aria-label", "Champion scatterplot: win rate versus pick rate");
  let dots = d3.select(null), labelLayer, circles = [], byId = new Map(), drawnFor;

  function draw(ctx) {
    svg.selectAll("*").remove();
    const rows = [...ctx.rows].sort((a, b) => b.games_played - a.games_played || a.champion.localeCompare(b.champion));
    const x = d3.scaleLinear().domain([0, Math.max(10, Math.ceil(d3.max(rows, d => d.rate) / 10) * 10)]).range([M.l, W - M.r]);
    const y = d3.scaleLinear().domain([-5, 105]).range([H - M.b, M.t]);
    const r = d3.scaleSqrt().domain([0, d3.max(rows, d => d.games_played)]).range([0, 11]);

    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - M.b})`).call(d3.axisBottom(x).ticks(8).tickFormat(d => d + "%"));
    svg.append("g").attr("class", "axis").attr("transform", `translate(${M.l},0)`)
      .call(d3.axisLeft(y).tickValues(d3.range(0, 101, 20)).tickFormat(d => d + "%"));
    svg.append("text").attr("class", "axis-title").attr("x", (M.l + W - M.r) / 2).attr("y", H - 8).attr("text-anchor", "middle").text(ctx.rateTitle);
    svg.append("text").attr("class", "axis-title").attr("transform", `translate(14,${(M.t + H - M.b) / 2}) rotate(-90)`).attr("text-anchor", "middle").text("Win rate");
    svg.append("line").attr("class", "ref").attr("x1", M.l).attr("x2", W - M.r).attr("y1", y(50)).attr("y2", y(50));

    const nodes = ctx.mode === "team" ? relax(rows, x, y, r) : null;
    circles = rows.map((d, i) => ({ id: d.champion, x: nodes ? nodes[i].x : x(d.rate), y: nodes ? nodes[i].y : y(d.win_rate), r: r(d.games_played) }));
    byId = new Map(circles.map(c => [c.id, c]));

    const select = (e, d) => onChampionSelect(d.champion);
    dots = svg.append("g").selectAll("circle").data(rows).join("circle")
      .attr("class", "cdot").attr("cx", (d, i) => circles[i].x).attr("cy", (d, i) => circles[i].y).attr("r", d => r(d.games_played))
      .attr("tabindex", 0).attr("role", "button")
      .attr("aria-label", d => `${d.champion}: ${pct(d.win_rate)} win rate, ${d.games_played} games`)
      .on("click", select)
      .on("keydown", (e, d) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(e, d); } });
    dots.append("title").text(d => ctx.tip(d));
    labelLayer = svg.append("g");
  }

  return {
    update(state, ctx) {
      if (ctx.key !== drawnFor) { draw(ctx); drawnFor = ctx.key; }
      const sel = state.selectedChampion;
      dots.classed("low", d => ctx.isLow(d, state.minGames))
        .classed("selected", d => d.champion === sel)
        .classed("dim", d => sel && d.champion !== sel);
      dots.filter(d => d.champion === sel).raise();

      const top = [...ctx.rows].sort((a, b) => b.rate - a.rate || a.champion.localeCompare(b.champion)).slice(0, 5).map(d => d.champion);
      const names = [...new Set([...top, ...(sel && byId.has(sel) ? [sel] : [])])];
      const pts = names.map(n => ({ ...byId.get(n), text: n }));
      const placed = placeLabels(pts, circles, { x0: M.l, x1: W - 4, y0: M.t, y1: H - M.b });
      labelLayer.selectAll("text").data(placed, d => d.id).join("text")
        .attr("class", d => "label" + (d.id === sel ? " selected" : sel ? " dim" : ""))
        .attr("x", d => d.x).attr("y", d => d.y).attr("text-anchor", d => d.anchor).text(d => d.text);
    }
  };
}