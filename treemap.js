// treemap.js -- champions as tiles: area = ctx.rate, color = win rate. The top level is a row of win-rate
// columns ordered left (high) to right (low), so horizontal position shows the win-rate band.
// ctx comes from championRows(): tournament-wide with no team selected, otherwise only that
// team's champions with the team's own results. The layout is rebuilt when the team changes.
import { pct } from "./summaries.js";

const W = 640, H = 440;
// Single-hue brightness scale: pale blue = low win rate, dark blue = high win rate (20% to 80%, clamped).
const color = v => d3.interpolateBlues(0.18 + 0.82 * Math.min(1, Math.max(0, (v - 20) / 60)));
const lum = c => {
  const { r, g, b } = d3.rgb(c), f = v => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
// Pick white or near-black text, whichever has the higher contrast on the tile.
const textOn = c => {
  const L = lum(c) + 0.05;
  return 1.05 / L >= L / (lum("#1f1f1d") + 0.05) ? "#ffffff" : "#1f1f1d";
};
const fit = (s, w) => (s.length * 6.4 <= w ? s : s.slice(0, Math.max(0, Math.floor(w / 6.4) - 1)) + (w > 20 ? "…" : ""));

export function createTreemap(el, model, { onChampionSelect }, legendEl) {
  const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${W} ${H}`)
    .attr("role", "group").attr("aria-label", "Champion treemap");
  let tiles = d3.select(null), drawnFor;

  function draw(ctx) {
    svg.selectAll("*").remove();
    const groups = ctx.groups
      .map(g => ({ name: g.name, label: g.label, children: ctx.rows.filter(r => r.group === g.name) }))
      .filter(g => g.children.length);
    const h = d3.hierarchy({ name: "champions", children: groups }).sum(d => d.rate || 0).sort((a, b) => (a.depth === 1 ? 0 : b.value - a.value)); // keep group order, sort tiles by size
    // columns are laid out side by side, highest win rate first; tiles inside a column are squarified
    const tile = (node, x0, y0, x1, y1) => (node.depth === 0 ? d3.treemapDice : d3.treemapSquarify)(node, x0, y0, x1, y1);
    d3.treemap().tile(tile).size([W, H]).paddingInner(2).paddingTop(d => (d.depth === 1 ? 20 : 0)).round(true)(h);

    svg.append("g").selectAll("text").data(h.children).join("text").attr("class", "tier-label")
      .attr("x", d => d.x0 + 4).attr("y", d => d.y0 + 14).text(d => fit(d.data.label, d.x1 - d.x0 - 8));

    const select = (e, d) => onChampionSelect(d.data.champion);
    tiles = svg.append("g").selectAll("g").data(h.leaves()).join("g").attr("class", "tile")
      .attr("transform", d => `translate(${d.x0},${d.y0})`).attr("tabindex", 0).attr("role", "button")
      .attr("aria-label", d => `${d.data.champion}: ${pct(d.data.win_rate)} win rate,  ${pct(d.data.pick)} pick rate, ${pct(d.data.ban)} ban rate, ${d.data.games_played} games picked`)
      .on("click", select)
      .on("keydown", (e, d) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(e, d); } });

    tiles.append("title").text(d => ctx.tip(d.data));
    tiles.append("rect").attr("width", d => d.x1 - d.x0).attr("height", d => d.y1 - d.y0).attr("rx", 3)
      .attr("fill", d => color(d.data.win_rate));
    // text on the tile: as many lines as fit, in priority order
    const star = ctx.mode === "team" ? "*" : "";
    tiles.each(function (d) {
      const w = d.x1 - d.x0, ht = d.y1 - d.y0, r = d.data, fill = textOn(color(r.win_rate));
      if (w < 46 || ht < 22) return;
      const lines = [r.champion, `${pct(r.win_rate)} win`];
      if (w >= 140) lines.push(`${pct(r.pick)} pick rate, ${pct(r.ban)}${star} ban rate`);
      else lines.push(`${pct(r.pick)} pick rate`, `${pct(r.ban)}${star} ban rate`);
      const gm = `${r.games_played} game${r.games_played === 1 ? "" : "s"}`;
      lines.push(w - 8 >= (gm + " picked").length * 6.4 ? gm + " picked" : gm);
      const g = d3.select(this);
      lines.slice(0, Math.floor((ht - 8) / 14)).forEach((line, i) =>
        g.append("text").attr("class", "tile-text").attr("x", 5).attr("y", 15 + i * 14).attr("fill", fill).text(fit(line, w - 8)));
    });
  }

  // legend
  const lg = d3.select(legendEl);
  lg.append("span").text("Left to right = higher to lower win rate.");
  lg.append("span").text("Color:");
  lg.append("span").text("20% or less");
  lg.append("span").attr("class", "bar").attr("role", "img")
    .attr("aria-label", "Color scale from pale blue at 20% win rate to dark blue at 80%, with 50% in the middle")
    .style("background", `linear-gradient(90deg,${d3.range(0, 1.01, 0.25).map(t => color(20 + 60 * t)).join(",")})`);
  lg.append("span").text("80% or more (middle = 50%)");
  lg.append("span").attr("class", "swatch");
  const note = lg.append("span").style("white-space", "pre-line");

  return {
    update(state, ctx) {
      if (ctx.key !== drawnFor) { draw(ctx); drawnFor = ctx.key; }
      const sel = state.selectedChampion;
      tiles.classed("low", d => ctx.isLow(d.data, state.minGames))
        .classed("selected", d => d.data.champion === sel)
        .classed("dim", d => sel && d.data.champion !== sel);
      tiles.filter(d => d.data.champion === sel).raise();
      note.text(ctx.lowNote(state.minGames) +  '\n' + (ctx.banNote ? ` ${ctx.banNote}` : ""));
    }
  };
}