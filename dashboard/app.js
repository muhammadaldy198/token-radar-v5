const DATA = window.DATA;
const { farmPlan, farmEconomics } = window.UnmintedModel;

const { meta } = DATA;
// Positional rows from data.js (see main.ts), money in $k: name, category,
// tvl, change7d, ageDays, chains, chainCount, watch, value, odds,
// expected, rank, verdict. Net/hour is recomputed by the model, not stored.
for (const list of [meta.aboveFloor, meta.setAsideTop]) {
  for (const item of list) item[2] *= 1000;
}
for (const p of meta.peers) { p[2] *= 1000; p[3] *= 1000; }
const rows = DATA.rows.map(([n, c, t, g, a, ch, cc, w, v, o, e, r, vd]) => {
  const row = { n, c, t: t * 1000, g, a, ch: ch ? ch.split('|') : [], cc, w,
    v: v * 1000, o, e: e * 1000, r, vd };
  row.ph = Math.round(farmEconomics({ tvl: row.t, value: row.v, odds: o, chainCount: cc }).perHour);
  return row;
});
const ev = meta.evidence;
const app = document.getElementById('app');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const usd = (v) => {
  const a = Math.abs(v);
  if (a >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'B';
  if (a >= 1e6) return '$' + (v / 1e6).toFixed(a >= 1e8 ? 0 : 1) + 'M';
  if (a >= 1e3) return '$' + (v / 1e3).toFixed(0) + 'k';
  return '$' + Math.round(v);
};
const signed = (v) => (v >= 0 ? '+' : '−') + usd(Math.abs(v)).slice(0);
const pct = (v) => v === null || v === undefined ? '—'
  : (v >= 0 ? '+' : '') + v.toFixed(1) + '%';
const ageTxt = (a) => a === null ? 'date n/a'
  : a < 60 ? a + 'd old' : a < 730 ? Math.round(a / 30.4) + 'mo old'
  : (a / 365).toFixed(1) + 'y old';
const x2 = (v) => '×' + v.toFixed(3);
const verdictCounts = rows.reduce((a, r) => (a[r.vd] = (a[r.vd] || 0) + 1, a), {});

function topbar() {
  return `<div class="topbar">
    <div class="wordmark">UN<span>MINTED</span></div>
    <div class="topmeta">token launch radar · sealed DefiLlama snapshot ${esc(meta.asOf)}<br>
    ${meta.total} protocols accounted for · no network · records no token ≠ has none</div>
  </div>`;
}
function strip() {
  const L = meta.laneCounts;
  return `<div class="strip">
    <span><b>${meta.total}</b> protocols, one lane each:</span>
    <span><b>${L.traded}</b> already trade</span>
    <span><b>${L.setAside}</b> wrapped / staked / bridge / CEX set aside</span>
    <span><b>${L.board}</b> ranked here (${meta.watchlist} watchlist + ${meta.flagged} flagged above-floor + ${L.board - meta.watchlist - meta.flagged} below floor)</span>
    <span class="ok">watchlist ${meta.watchCovered}/${meta.watchlist} covered ✓</span>
  </div>`;
}

const params = new URLSearchParams(location.search);
const state = {
  q: params.get('q') || '',
  verdict: params.get('verdict') || 'all',
  cat: params.get('cat') || 'all',
  watch: params.get('watch') || 'all',
  sort: params.get('sort') || 'rank',
};
function filtered() {
  let out = rows.filter((r) =>
    (state.verdict === 'all' ||
      (state.verdict === 'actionable' ? r.vd !== 'SKIP' : r.vd === state.verdict)) &&
    (state.cat === 'all' || r.c === state.cat) &&
    (state.watch === 'all' || r.w === 1) &&
    (!state.q || (r.n + ' ' + r.c).toLowerCase().includes(state.q.toLowerCase())));
  const key = { rank: (r) => r.r, expected: (r) => -r.e, odds: (r) => -r.o,
    tvl: (r) => -r.t, perHour: (r) => -r.ph, growth: (r) => -(r.g ?? -999) }[state.sort];
  return out.sort((a, b) => key(a) - key(b) || a.r - b.r);
}
function rowHtml(r, maxExpected) {
  return `<tr class="row" data-rank="${r.r}">
    <td class="rank num">${r.r}</td>
    <td class="pname">${esc(r.n)} ${r.w === 1 ? '<span class="watch">WATCHLIST</span>' : r.w === 2 ? '<span class="watch">OFF-WATCHLIST</span>' : ''}
      <small>${esc(r.ch.slice(0, 3).join(' · '))}${r.cc > 3 ? ' +' + (r.cc - 3) : ''}</small></td>
    <td class="hide-t">${esc(r.c)}</td>
    <td class="num">${usd(r.t)}</td>
    <td class="num hide-m ${r.g >= 0 ? 'pos' : 'neg'}">${pct(r.g)}</td>
    <td class="num hide-t">${ageTxt(r.a)}</td>
    <td class="num">${usd(r.v)}</td>
    <td class="num">${Math.round(r.o * 100)}%</td>
    <td class="num"><b>${usd(r.e)}</b><div class="bar"><i style="width:${Math.max(2, 100 * r.e / maxExpected)}%"></i></div></td>
    <td><span class="badge b-${r.vd}">${r.vd}</span></td>
    <td class="num hide-m ${r.ph >= 0 ? 'pos' : 'neg'}">${signed(r.ph)}/h</td>
  </tr>`;
}
function modelPanel() {
  const dropped = ev.dropped.map(([name, e]) =>
    `<tr><td>${esc(name)}</td><td class="num">${x2(e.loo)}</td><td class="num">${x2(e.walk)}</td><td>dropped</td></tr>`).join('');
  return `<section class="panel">
    <h2>The value model, tested blind twice</h2>
    <p>Conditional launch value is fitted on the ${ev.peers} traded peers outside the
    set-aside categories, with a sane recorded market cap and a known listed date.
    Size, size curvature and chain count each passed both held-out tests in sequence;
    nothing else survived:</p>
    <div class="formula">log10(value) = ${ev.beta[0].toFixed(3)} + ${ev.beta[1].toFixed(3)}×(log10(TVL)−8) ${ev.beta[2].toFixed(3)}×(log10(TVL)−8)² ${ev.beta[3].toFixed(3)}×log10(chains+1)</div>
    <table><tr><th>Model</th><th class="num">Leave-one-out</th><th class="num">Older→newer</th><th></th></tr>
    <tr><td>Flat mcap/TVL multiple</td><td class="num">${x2(ev.flat.loo)}</td><td class="num">${x2(ev.flat.walk)}</td><td>baseline</td></tr>
    <tr><td><b>Size + curvature + chains (kept)</b></td><td class="num"><b>${x2(ev.sizeCurve.loo)}</b></td><td class="num"><b>${x2(ev.sizeCurve.walk)}</b></td><td><b>kept</b></td></tr>
    ${dropped}</table>
    <p>Median fold error on held-out peers. Growth, age and category each failed at
    least one test on top of the kept terms, so they move the odds or the plan, never the price.</p>
    <h3>Launch odds</h3>
    <p>Logistic P(records a token) on size, age, growth, shrunk category, fitted on
    ${ev.eligible} protocols not set aside. Brier <b>${ev.odds.brier.toFixed(3)}</b> vs base
    ${ev.odds.baseBrier.toFixed(3)} (5-fold), <b>${ev.odds.walk.toFixed(3)}</b> vs
    ${ev.odds.walkBase.toFixed(3)} older→newer. 2-year odds are the survival step
    (F(age+2y)−F(age))/(1−F(age)): years with no token means <i>less</i> likely to launch soon.</p>
    <h3>Farm verdicts</h3>
    <p>Stated scenario: pool 5% of conditional value, farmers scaling with size,
    allocation ∝ √deposit capped 3×, costs = gas + 6% capital (6mo) + time $15/h,
    tier chosen for best net/hour. FARM needs net &gt; $150 and &gt; $25/h; most rows SKIP.</p>
  </section>`;
}
function ledgerPanel() {
  const above = meta.aboveFloor.map(([n, c, t]) =>
    `<tr><td>${esc(n)}</td><td>${esc(c ?? '—')}</td><td class="num">${usd(t)}</td></tr>`).join('');
  const aside = meta.setAsideTop.map(([n, why, t]) =>
    `<tr><td>${esc(n)}</td><td>${esc(why)}</td><td class="num">${usd(t)}</td></tr>`).join('');
  return `<section class="panel">
    <h2>Lane ledger: where the other ${meta.total - meta.laneCounts.board} went</h2>
    <p>Above the $50M floor yet off the house watchlist (${meta.flagged}, largest below):
    the watchlist rule also excludes parent-linked products, a field this snapshot does
    not carry. They are ranked with an OFF-WATCHLIST flag — the launch, if any, may
    belong to a parent — never silently treated as clean pre-token protocols.</p>
    <table><tr><th>Protocol</th><th>Category</th><th class="num">TVL</th></tr>${above}</table>
    <h3>Largest set-asides (wrapped / staked / bridge / CEX)</h3>
    <table><tr><th>Protocol</th><th>Reason</th><th class="num">TVL</th></tr>${aside}</table>
    <p>${meta.laneCounts.traded} protocols already record a token and are never ranked;
    ${ev.peers} of them, outside the set-aside categories, price the board as peers.
    A protocol “records no token” in this snapshot — that is DefiLlama's record, not proof none exists.</p>
  </section>`;
}
function boardView() {
  const cats = [...new Set(rows.map((r) => r.c))].sort();
  const list = filtered();
  const maxExpected = Math.max(...rows.map((r) => r.e));
  app.innerHTML = `<div class="wrap">${topbar()}
    <div class="hero">
      <div>
        <h1>${meta.total - meta.laneCounts.traded} protocols record no token. <em>${rows.length} ranked, ${verdictCounts.FARM} worth farming.</em></h1>
        <p class="lede">Ranked by <b>expected launch value</b> = conditional value from size, curvature and chains
        fitted on ${ev.peers} traded peers outside the set-aside categories (held-out error ${x2(ev.sizeCurve.loo)} leave-one-out,
        ${x2(ev.sizeCurve.walk)} older→newer, vs ${x2(ev.flat.loo)} for a flat multiple)
        × <b>2-year launch odds</b> that fall with age. Every row carries a costed farm plan
        and a verdict: <b>FARM ${verdictCounts.FARM} · THIN ${verdictCounts.THIN} · SKIP ${verdictCounts.SKIP}</b>.</p>
      </div>
      <div class="kpis">
        <div class="kpi"><b>${meta.watchCovered}/${meta.watchlist}</b><span>watchlist covered</span></div>
        <div class="kpi"><b>${ev.peers}</b><span>traded peers pricing value</span></div>
        <div class="kpi"><b>${x2(ev.sizeCurve.loo)} / ${x2(ev.sizeCurve.walk)}</b><span>value error LOO / walk-forward</span></div>
        <div class="kpi"><b>${ev.odds.brier.toFixed(3)}</b><span>odds Brier (base ${ev.odds.baseBrier.toFixed(3)})</span></div>
      </div>
    </div>
    ${strip()}
    <div class="controls">
      <label>Search<input id="q" type="search" value="${esc(state.q)}" placeholder="name or category"></label>
      <label>Verdict<select id="verdict">
        ${[['all', 'All verdicts'], ['actionable', 'FARM + THIN'], ['FARM', 'FARM'], ['THIN', 'THIN'], ['SKIP', 'SKIP']]
          .map(([v, t]) => `<option value="${v}" ${state.verdict === v ? 'selected' : ''}>${t}</option>`).join('')}
      </select></label>
      <label>Category<select id="cat"><option value="all">All categories</option>
        ${cats.map((c) => `<option ${state.cat === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
      </select></label>
      <label>List<select id="watch">
        <option value="all" ${state.watch === 'all' ? 'selected' : ''}>Whole board</option>
        <option value="watch" ${state.watch === 'watch' ? 'selected' : ''}>Watchlist only</option>
      </select></label>
      <label>Sort<select id="sort">
        ${[['rank', 'Expected value'], ['odds', 'Launch odds'], ['tvl', 'TVL'], ['perHour', 'Net / hour'], ['growth', '7d growth']]
          .map(([v, t]) => `<option value="${v}" ${state.sort === v ? 'selected' : ''}>${t}</option>`).join('')}
      </select></label>
      <div class="count">${list.length} of ${rows.length} rows · click a row for its farm plan</div>
    </div>
    <div class="tablewrap"><table><thead><tr>
      <th class="num">#</th><th>Protocol</th><th class="hide-t">Category</th>
      <th class="num">TVL</th><th class="num hide-m">7d</th><th class="num hide-t">Age</th>
      <th class="num">Value if launched</th><th class="num">Odds 2y</th>
      <th class="num">Expected</th><th>Verdict</th><th class="num hide-m">Net/h</th>
    </tr></thead><tbody>${list.map((r) => rowHtml(r, maxExpected)).join('')}</tbody></table></div>
    <div class="grid2">${modelPanel()}${ledgerPanel()}</div>
    <div class="foot"><span>Unminted · snapshot ${esc(meta.asOf)} · implied value is this board's claim, not a promise or a date prediction.</span>
    <span>Value = size+curvature+chains on ${ev.peers} peers · Odds = survival step · Farm = stated 5%-pool scenario</span></div>
  </div>`;
  const rerender = () => boardView();
  document.getElementById('q').addEventListener('input', (e) => { state.q = e.target.value; rerender(); restoreFocus(); });
  for (const id of ['verdict', 'cat', 'watch', 'sort']) {
    document.getElementById(id).addEventListener('change', (e) => { state[id] = e.target.value; rerender(); });
  }
  app.querySelectorAll('tr.row').forEach((tr) =>
    tr.addEventListener('click', () => { location.hash = '#/p/' + tr.dataset.rank; }));
}
function restoreFocus() {
  const q = document.getElementById('q');
  q.focus(); q.setSelectionRange(q.value.length, q.value.length);
}
function nearestPeers(r) {
  return meta.peers.filter(([, c]) => !['Bridge','Canonical Bridge','Liquid Staking','Liquid Restaking','Restaked BTC','CEX'].includes(c))
    .map(([n, c, t, m]) => ({ n, c, t, m,
      d: Math.abs(Math.log10(t) - Math.log10(r.t)) + (c === r.c ? 0 : 0.35) }))
    .sort((a, b) => a.d - b.d).slice(0, 6);
}
function detailView(r) {
  const plan = farmPlan({ name: r.n, cat: r.c, tvl: r.t, value: r.v, odds: r.o,
    chains: r.ch, chainCount: r.cc });
  const e = plan.econ;
  const peers = nearestPeers(r).map((p) =>
    `<tr><td>${esc(p.n)}</td><td>${esc(p.c)}</td><td class="num">${usd(p.t)}</td>
     <td class="num">${usd(p.m)}</td><td class="num">${(p.m / p.t).toFixed(2)}×</td></tr>`).join('');
  const steps = plan.steps.map(([text, min, cost, tx]) =>
    `<tr><td>${esc(text.startsWith('Verdict') ? 'Verdict' : text.split('·')[0].trim())}</td><td>${esc(text)}</td>
     <td class="num">${min ? min + ' min' : '—'}</td><td class="num">${cost ? '$' + cost : '—'}</td>
     <td class="num">${tx || '—'}</td></tr>`).join('');
  const wmax = Math.max(e.ev, e.cost, Math.abs(e.net), 1);
  const wrow = (label, v, cls) => `<div class="wrow"><span>${label}</span>
    <div class="track"><div class="fill ${cls}" style="width:${Math.max(2, 100 * Math.abs(v) / wmax)}%"></div></div>
    <output>${signed(v)}</output></div>`;
  app.innerHTML = `<div class="wrap">${topbar()}
    <button class="back" id="back">← back to the board</button>
    <div class="detail-head">
      <div>
        <h1>#${r.r} ${esc(r.n)} <span class="badge b-${r.vd}">${r.vd}</span></h1>
        <p class="lede">${esc(r.c)} · ${r.w === 1 ? 'on the house watchlist · ' : r.w === 2 ? 'OFF-WATCHLIST: above the $50M floor yet off the house watchlist, so a parent protocol may own any launch · ' : ''}${ageTxt(r.a)} ·
        ${r.cc} chain${r.cc === 1 ? '' : 's'}: ${esc(r.ch.join(', '))}${r.cc > r.ch.length ? ' +' + (r.cc - r.ch.length) + ' more' : ''}.
        It records no token in the ${esc(meta.asOf)} snapshot. If it launched at the model's
        price it would be worth <b>${usd(r.v)}</b>; at <b>${Math.round(r.o * 100)}%</b> 2-year odds
        the expected value is <b>${usd(r.e)}</b>.</p>
        <div class="facts">
          <div class="fact"><b>${usd(r.t)}</b><span>TVL</span></div>
          <div class="fact"><b>${pct(r.g)}</b><span>TVL 7d</span></div>
          <div class="fact"><b>${usd(r.v)}</b><span>value if launched</span></div>
          <div class="fact"><b>${Math.round(r.o * 100)}%</b><span>launch odds 2y</span></div>
          <div class="fact"><b>${usd(r.e)}</b><span>expected value</span></div>
          <div class="fact"><b>$${e.deposit.toLocaleString('en-US')}</b><span>farm tier</span></div>
          <div class="fact"><b>${signed(e.net)}</b><span>net, 6 months</span></div>
          <div class="fact"><b>${signed(e.perHour)}/h</b><span>net per active hour</span></div>
        </div>
      </div>
      <section class="panel">
        <h2>Farm maths, netted</h2>
        <p>Pool scenario 5% of ${usd(r.v)} = ${usd(e.pool)} over ~${e.farmers.toLocaleString('en-US')}
        active farmers; the $${e.deposit.toLocaleString('en-US')} tier's gross share is ${usd(e.gross)},
        worth ${usd(e.ev)} at ${Math.round(r.o * 100)}% odds.</p>
        <div class="wfall">
          ${wrow('Expected reward', e.ev, '')}
          ${wrow('Gas / fees', -e.gas, 'cost')}
          ${wrow('Capital 6% × 6mo', -e.capital, 'cost')}
          ${wrow(`Time ${e.timeH.toFixed(1)}h × $15`, -e.timeCost, 'cost')}
          ${wrow('Net', e.net, 'net')}
        </div>
        <p>Verdict <b>${r.vd}</b>: ${r.vd === 'FARM' ? 'clears net &gt; $150 and &gt; $25/h.'
          : r.vd === 'THIN' ? 'positive, but under the FARM bar — only with idle capital.'
          : 'expected reward does not cover all-in cost. Do not farm this one.'}</p>
      </section>
    </div>
    <section class="panel" style="margin-top:18px">
      <h2>Farm plan: 10 steps, costed</h2>
      <table class="steps"><tr><th>When</th><th>Step</th><th class="num">Time</th><th class="num">Cost</th><th class="num">Tx</th></tr>${steps}</table>
    </section>
    <div class="grid2">
      <section class="panel">
        <h2>Nearest traded peers</h2>
        <p>What similar-sized protocols' tokens actually record. The model prices
        ${esc(r.n)} at ${(r.v / r.t).toFixed(2)}× TVL; peers nearby record:</p>
        <table><tr><th>Peer</th><th>Category</th><th class="num">TVL</th><th class="num">Mcap</th><th class="num">Mcap/TVL</th></tr>${peers}</table>
        <h3>What moves this value</h3>
        <p>Size, its curvature and chain count, by design: doubling TVL multiplies value by
        about ${Math.pow(2, ev.beta[1]).toFixed(2)}× before curvature. Growth, age and category
        were tested and dropped — they failed held-out tests, so they move the odds or the plan, never the price.</p>
      </section>
      <section class="panel">
        <h2>Integrity</h2>
        <p>Watchlist ${meta.watchCovered}/${meta.watchlist} · ${meta.total} protocols, one lane each
        (${meta.laneCounts.traded} traded, ${meta.laneCounts.setAside} set aside, ${meta.laneCounts.board}
        ranked incl. ${meta.flagged} flagged) · value error ${x2(ev.sizeCurve.loo)} LOO /
        ${x2(ev.sizeCurve.walk)} walk-forward · odds Brier ${ev.odds.brier.toFixed(3)} vs
        ${ev.odds.baseBrier.toFixed(3)} base. This page renders the rows board.json carries.</p>
      </section>
    </div>
    <div class="foot"><span>Unminted · ${esc(r.n)} · records no token ≠ has none · odds are a model, not a promise.</span>
    <span>Rank #${r.r} of ${rows.length} by expected value</span></div>
  </div>`;
  document.getElementById('back').addEventListener('click', () => { location.hash = ''; });
}
function route() {
  const m = location.hash.match(/^#\/p\/(.+)$/);
  const rank = m ? Number(m[1]) : Number(params.get('rank'));
  const row = rank && rows.find((r) => r.r === rank);
  if (row) detailView(row); else boardView();
  window.scrollTo(0, 0);
}
addEventListener('hashchange', route);
route();
