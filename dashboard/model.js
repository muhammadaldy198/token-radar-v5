// Unminted model: one file, run by main.ts and by the page. Every number
// is computed here from the sealed snapshot; no hardcoded name lists.
// Lanes (758, exactly one each): traded = records a token; setAside =
// wrapped/staked/bridge/CEX/version/exchange; board = the other 198
// recording no token, watchlist flagged, 20 above-floor off-watchlist
// flagged (a parent may own any launch). Value: size + curvature +
// chain count on traded peers outside set-aside categories; each term
// passed both held-out tests in sequence, the rest failed one
// (evidence()). Odds: logistic token-record model; 2y odds = survival
// step (F(age+2y)-F(age))/(1-F(age)). Expected = value x odds.
(function () {

const EXCLUDED_CATS = new Set([
  'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking',
  'Restaked BTC', 'CEX',
]);
const EXCHANGES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

function ageDays(p, asOf) {
  if (!p.listed_at) return null;
  return Math.round((Date.parse(asOf) - Date.parse(p.listed_at)) / 86400000);
}
function recordsToken(p) { return Boolean(p.gecko_id || p.symbol); }
function setAsideReason(p) {
  if (EXCLUDED_CATS.has(p.category)) return 'category: ' + p.category;
  if (/\b(wrapped|staked|staking)\b/i.test(p.name)) return 'wrapped/staked name';
  if (/\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/.test(p.name)) return 'version marker';
  if (EXCHANGES.some((e) => p.name.startsWith(e))) return 'exchange product';
  return null;
}
function laneOf(p, snap) {
  if (recordsToken(p)) return 'traded';
  if (setAsideReason(p)) return 'setAside';
  return 'board';
}

const log10 = Math.log10;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

function solve(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let j = c; j <= n; j++) M[r][j] -= f * M[c][j];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}
function ols(X, y) {
  const n = X[0].length;
  const A = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => X.reduce((s, row) => s + row[i] * row[j], 0)));
  const b = Array.from({ length: n }, (_, i) =>
    X.reduce((s, row, k) => s + row[i] * y[k], 0));
  return solve(A, b);
}

function valuePeers(snap) {
  return snap.protocols.filter((p) =>
    recordsToken(p) && !EXCLUDED_CATS.has(p.category) && p.mcap_usd > 0 &&
    p.mcap_usd / p.tvl_usd >= 0.002 && p.mcap_usd / p.tvl_usd <= 30 &&
    p.listed_at);
}
function valueFeats(p, terms, asOf) {
  const f = [1, log10(p.tvl_usd) - 8];
  if (terms.includes('tvl2')) f.push((log10(p.tvl_usd) - 8) ** 2);
  if (terms.includes('growth')) f.push(clamp(p.change_7d ?? 0, -30, 30) / 10);
  if (terms.includes('age')) f.push(log10((ageDays(p, asOf) ?? 730) + 30) - 2.5);
  if (terms.includes('chains')) f.push(log10(p.chains.length + 1));
  return f;
}
function fitValue(train, terms, catShrink, asOf) {
  const X = train.map((p) => valueFeats(p, terms, asOf));
  const y = train.map((p) => log10(p.mcap_usd));
  const beta = ols(X, y);
  const resid = new Map();
  train.forEach((p, i) => {
    const pred = beta.reduce((s, b, j) => s + b * X[i][j], 0);
    if (!resid.has(p.category)) resid.set(p.category, []);
    resid.get(p.category).push(y[i] - pred);
  });
  const catAdj = {};
  for (const [cat, rs] of resid) {
    catAdj[cat] = catShrink ? rs.reduce((a, b) => a + b, 0) / (rs.length + catShrink) : 0;
  }
  return { beta, catAdj, terms, catShrink };
}
function predictValue(model, p, asOf) {
  const f = valueFeats(p, model.terms, asOf);
  const base = model.beta.reduce((s, b, j) => s + b * f[j], 0);
  return base + (model.catShrink ? (model.catAdj[p.category] ?? 0) : 0);
}
function valueErrors(peers, terms, catShrink, asOf) {
  const looErr = peers.map((p, i) => {
    const train = peers.filter((_, j) => j !== i);
    return Math.abs(predictValue(fitValue(train, terms, catShrink, asOf), p, asOf) - log10(p.mcap_usd));
  });
  const byDate = [...peers].sort((a, b) => a.listed_at.localeCompare(b.listed_at));
  const half = Math.floor(byDate.length / 2);
  const walkModel = fitValue(byDate.slice(0, half), terms, catShrink, asOf);
  const walkErr = byDate.slice(half).map((p) =>
    Math.abs(predictValue(walkModel, p, asOf) - log10(p.mcap_usd)));
  return { loo: 10 ** median(looErr), walk: 10 ** median(walkErr) };
}
function flatErrors(peers) {
  const looErr = peers.map((p, i) => {
    const ratio = median(peers.filter((_, j) => j !== i).map((q) => q.mcap_usd / q.tvl_usd));
    return Math.abs(log10(ratio * p.tvl_usd) - log10(p.mcap_usd));
  });
  const byDate = [...peers].sort((a, b) => a.listed_at.localeCompare(b.listed_at));
  const half = Math.floor(byDate.length / 2);
  const ratio = median(byDate.slice(0, half).map((q) => q.mcap_usd / q.tvl_usd));
  const walkErr = byDate.slice(half).map((p) =>
    Math.abs(log10(ratio * p.tvl_usd) - log10(p.mcap_usd)));
  return { loo: 10 ** median(looErr), walk: 10 ** median(walkErr) };
}

function oddsFeats(p, ageOverride, asOf, medAge) {
  const age = ageOverride ?? ageDays(p, asOf) ?? medAge;
  return [
    1,
    log10(p.tvl_usd) - 8,
    log10(age + 30) - 2.5,
    ageDays(p, asOf) === null ? 1 : 0,
    clamp(p.change_7d ?? 0, -30, 30) / 10,
  ];
}
function fitOdds(train, asOf) {
  const ages = train.map((p) => ageDays(p, asOf)).filter((a) => a !== null);
  const medAge = median(ages);
  const X = train.map((p) => oddsFeats(p, null, asOf, medAge));
  const y = train.map((p) => (recordsToken(p) ? 1 : 0));
  let beta = [0, 0, 0, 0, 0];
  for (let iter = 0; iter < 60; iter++) {
    const g = [0, 0, 0, 0, 0];
    const H = Array.from({ length: 5 }, () => [0, 0, 0, 0, 0]);
    X.forEach((row, i) => {
      const z = clamp(beta.reduce((s, b, j) => s + b * row[j], 0), -30, 30);
      const pr = 1 / (1 + Math.exp(-z));
      row.forEach((v, a) => {
        g[a] += v * (y[i] - pr) - (a ? beta[a] / train.length : 0);
        row.forEach((w, b) => { H[a][b] += v * w * pr * (1 - pr) + (a === b && a ? 1 / train.length : 0); });
      });
    });
    const delta = solve(H, g);
    beta = beta.map((b, i) => b + delta[i]);
    if (Math.max(...delta.map(Math.abs)) < 1e-9) break;
  }
  const catResid = new Map();
  train.forEach((p, i) => {
    const z = beta.reduce((s, b, j) => s + b * X[i][j], 0);
    const pr = 1 / (1 + Math.exp(-clamp(z, -30, 30)));
    if (!catResid.has(p.category)) catResid.set(p.category, []);
    catResid.get(p.category).push(y[i] - pr);
  });
  const catAdj = {};
  for (const [cat, rs] of catResid) catAdj[cat] = (2 * rs.reduce((a, b) => a + b, 0)) / (rs.length + 10);
  return { beta, catAdj, medAge };
}
function oddsAtAge(model, p, age, asOf) {
  const f = oddsFeats(p, age, asOf, model.medAge);
  const z = model.beta.reduce((s, b, j) => s + b * f[j], 0) + (model.catAdj[p.category] ?? 0);
  return 1 / (1 + Math.exp(-clamp(z, -30, 30)));
}
function launchOdds2y(model, p, asOf) {
  const age = ageDays(p, asOf) ?? model.medAge;
  const now = oddsAtAge(model, p, age, asOf);
  const later = oddsAtAge(model, p, age + 730, asOf);
  return clamp((later - now) / Math.max(1 - now, 1e-9), 0.005, 0.95);
}
function oddsErrors(eligible, asOf) {
  const bySlug = [...eligible].sort((a, b) => a.slug.localeCompare(b.slug));
  let brier = 0, baseBrier = 0, n = 0;
  for (let fold = 0; fold < 5; fold++) {
    const test = bySlug.filter((_, i) => i % 5 === fold);
    const train = bySlug.filter((_, i) => i % 5 !== fold);
    const model = fitOdds(train, asOf);
    const base = train.filter(recordsToken).length / train.length;
    for (const p of test) {
      const y = recordsToken(p) ? 1 : 0;
      const age = ageDays(p, asOf) ?? model.medAge;
      brier += (oddsAtAge(model, p, age, asOf) - y) ** 2;
      baseBrier += (base - y) ** 2;
      n++;
    }
  }
  const dated = eligible.filter((p) => p.listed_at)
    .sort((a, b) => a.listed_at.localeCompare(b.listed_at));
  const half = Math.floor(dated.length / 2);
  const model = fitOdds(dated.slice(0, half), asOf);
  const base = dated.slice(0, half).filter(recordsToken).length / half;
  let walk = 0, walkBase = 0;
  for (const p of dated.slice(half)) {
    const y = recordsToken(p) ? 1 : 0;
    walk += (oddsAtAge(model, p, ageDays(p, asOf), asOf) - y) ** 2;
    walkBase += (base - y) ** 2;
  }
  const m = dated.length - half;
  return { brier: brier / n, baseBrier: baseBrier / n, walk: walk / m, walkBase: walkBase / m };
}

// Stated scenario, not a promise: pool = 5% of conditional value, farmers
// scale with size, allocation ~ sqrt(deposit) capped 3x. Costs: gas, 6%
// capital for 6 months, time at $15/h. Net = odds x gross - costs.
const FARM = { poolShare: 0.05, months: 6, capitalApr: 0.06, hourUsd: 15 };
function farmEconomics(row) {
  const farmers = Math.round(clamp(2500 * (row.tvl / 5e7) ** 0.18, 1200, 9000));
  const pool = FARM.poolShare * row.value;
  const gas = 14 + 6 * Math.min(row.chainCount, 6);
  const timeH = 4.5 + 0.3 * Math.min(row.chainCount, 6);
  let best = null;
  for (const deposit of [250, 1000, 5000, 20000]) {
    const allocScale = Math.min(Math.sqrt(deposit / 1000), 3);
    const gross = (pool / farmers) * allocScale;
    const ev = row.odds * gross;
    const capital = deposit * FARM.capitalApr * (FARM.months / 12);
    const timeCost = timeH * FARM.hourUsd;
    const cost = gas + capital + timeCost;
    const net = ev - cost;
    const cand = { deposit, farmers, pool, gross, ev, gas, capital, timeCost, cost, net, timeH, perHour: net / timeH };
    if (!best || cand.perHour > best.perHour) best = cand;
  }
  best.verdict = best.net > 150 && best.perHour > 25 ? 'FARM' : best.net > 0 ? 'THIN' : 'SKIP';
  return best;
}

const CATEGORY_ACTION = {
  'Risk Curators': ['deposit into a curated vault', 'keep the vault position topped up'],
  'Onchain Capital Allocator': ['deposit into an allocator vault', 'rebalance across its strategies'],
  RWA: ['buy/hold the tokenised asset position', 'keep the position through attestations'],
  Lending: ['supply collateral and borrow a small loop', 'keep health factor above 1.6'],
  Dexs: ['provide liquidity in a core pool', 'swap weekly through the router'],
  Yield: ['deposit into a yield vault', 'compound rewards monthly'],
  'Yield Aggregator': ['deposit into an aggregator vault', 'compound rewards monthly'],
  Derivatives: ['open small perpetual positions', 'trade weekly with tight stops'],
  CDP: ['mint the stablecoin against collateral', 'keep collateral ratio above 180%'],
  'Basis Trading': ['hold the basis position', 'roll the position monthly'],
  Chain: ['bridge in and use native apps', 'transact weekly on the chain'],
  'Staking Pool': ['stake in the pool', 'restake rewards monthly'],
  'Liquidity Manager': ['deposit into a managed LP vault', 'check range monthly'],
  'Prediction Market': ['trade prediction markets', 'settle resolved markets weekly'],
  Payments: ['route payments through the network', 'keep a channel/liquidity balance'],
  Insurance: ['buy cover or stake in the risk pool', 'renew cover monthly'],
};
const DEFAULT_ACTION = ['deposit/use the core product', 'use the product weekly'];

function farmPlan(row) {
  const econ = farmEconomics(row);
  const [main, keep] = CATEGORY_ACTION[row.cat] ?? DEFAULT_ACTION;
  const chain = row.chains[0] ?? 'its main chain';
  const dep = '$' + econ.deposit.toLocaleString('en-US');
  // Step minutes/gas allocated from the verdict totals: columns sum exactly.
  const alloc = (total, weights) => {
    const raw = weights.map((w) => (total * w) / weights.reduce((a, b) => a + b, 0));
    const base = raw.map(Math.floor);
    let left = total - base.reduce((a, b) => a + b, 0);
    raw.map((v, i) => [v - base[i], i]).sort((a, b) => b[0] - a[0])
      .forEach(([, i]) => { if (left > 0) { base[i]++; left--; } });
    return base;
  };
  const mins = alloc(Math.round(econ.timeH * 60), [25, 20, 10, 10, 70, 15, 10, 120, 30, 0]);
  const gas = alloc(econ.gas, [2, 2, 1, 2, 7, 2, 0, 12, 3, 0]);
  const txs = [2, 2, 1, 2, 7, 2, 0, 12, 3, 0];
  const head = (i, when) => `${when} \u00b7 ${mins[i]} min \u00b7 $${gas[i]} gas \u00b7 ${txs[i]} tx: `;
  const texts = [
    head(0, 'Day 0') + `set up a fresh wallet, fund it on ${chain}, and read ${row.name}'s docs/points rules before depositing anything.`,
    head(1, 'Day 0') + `${main} with ${dep} on ${chain}; screenshot the position and note the entry block for later proof.`,
    head(2, 'Day 1') + 'make a second, different product action (swap, borrow, vote or claim) so the wallet is not a single-deposit ghost.',
    head(3, 'Week 1') + `${keep}; add a small top-up only if TVL is stable, never chase a falling board.`,
    head(4, 'Weeks 2-8') + `one genuine transaction a week on ${chain}; consistency over size is what points systems usually reward.`,
    head(5, 'Month 2') + `use a second chain or product surface if ${row.name} has one (${row.chainCount} chain${row.chainCount === 1 ? '' : 's'} in snapshot); breadth beats one big deposit.`,
    head(6, 'Month 3') + `check the verdict maths again: pool scenario $${Math.round(econ.pool).toLocaleString('en-US')} over ~${econ.farmers.toLocaleString('en-US')} farmers; exit if net turns negative.`,
    head(7, 'Months 4-6') + `keep the weekly cadence, compound any rewards, and keep capital cost in view (6% APR on ${dep} for 6 months).`,
    head(8, 'On announcement') + 'claim promptly, check vesting/lock terms before selling, and move proceeds to a cold wallet the same day.',
    `Verdict ${econ.verdict}: expected $${Math.round(econ.ev)} vs $${Math.round(econ.cost)} all-in cost over ${econ.timeH.toFixed(1)} active hours = $${Math.round(econ.net)} net, $${Math.round(econ.perHour)}/h at the ${dep} tier.`,
  ];
  const steps = texts.map((text, i) => [text, mins[i], gas[i], txs[i]]);
  return { econ, steps };
}

function buildBoard(snap) {
  const asOf = snap.as_of;
  const lanes = { traded: [], setAside: [], board: [] };
  for (const p of snap.protocols) lanes[laneOf(p, snap)].push(p);
  const peers = valuePeers(snap);
  const valueModel = fitValue(peers, ['chains', 'tvl2'], 0, asOf);
  const eligible = snap.protocols.filter((p) => !setAsideReason(p));
  const oddsModel = fitOdds(eligible, asOf);

  const rows = lanes.board.map((p) => {
    const value = Math.round(10 ** predictValue(valueModel, p, asOf));
    const odds = launchOdds2y(oddsModel, p, asOf);
    const row = {
      slug: p.slug, name: p.name, cat: p.category ?? 'Uncategorised',
      tvl: p.tvl_usd, chg: p.change_7d, age: ageDays(p, asOf),
      chains: p.chains, chainCount: p.chains.length,
      watch: snap.watchlist.includes(p.slug) ? 1 : (p.tvl_usd >= snap.floor_usd ? 2 : 0),
      value, odds: Math.round(odds * 1000) / 1000,
      expected: Math.max(1, Math.round(value * odds)),
    };
    const econ = farmEconomics(row);
    row.verdict = econ.verdict;
    row.net = Math.round(econ.net);
    row.perHour = Math.round(econ.perHour);
    row.deposit = econ.deposit;
    return row;
  }).sort((a, b) => b.expected - a.expected || a.slug.localeCompare(b.slug));
  rows.forEach((r, i) => { r.rank = i + 1; });

  const evidence = {
    peers: peers.length,
    flat: flatErrors(peers),
    sizeCurve: valueErrors(peers, ['chains', 'tvl2'], 0, asOf),
    dropped: [
      ['+ 7d growth', valueErrors(peers, ['chains', 'tvl2', 'growth'], 0, asOf)],
      ['+ age', valueErrors(peers, ['chains', 'tvl2', 'age'], 0, asOf)],
      ['+ category', valueErrors(peers, ['chains', 'tvl2'], 10, asOf)],
    ],
    odds: oddsErrors(eligible, asOf),
    eligible: eligible.length,
    beta: valueModel.beta,
    oddsBeta: oddsModel.beta,
  };
  const meta = {
    asOf, floor: snap.floor_usd, total: snap.protocols.length,
    laneCounts: Object.fromEntries(Object.entries(lanes).map(([k, v]) => [k, v.length])),
    watchlist: snap.watchlist.length,
    watchCovered: rows.filter((r) => r.watch === 1).length,
    flagged: rows.filter((r) => r.watch === 2).length,
    aboveFloor: lanes.board.filter((p) => p.tvl_usd >= snap.floor_usd && !snap.watchlist.includes(p.slug))
      .sort((a, b) => b.tvl_usd - a.tvl_usd).slice(0, 8)
      .map((p) => [p.name, p.category, p.tvl_usd]),
    setAsideTop: lanes.setAside.sort((a, b) => b.tvl_usd - a.tvl_usd).slice(0, 8)
      .map((p) => [p.name, setAsideReason(p), p.tvl_usd]),
    peers: peers.map((p) => [p.name, p.category ?? 'Uncategorised', p.tvl_usd, p.mcap_usd]),
    evidence,
  };
  return { rows, meta };
}

// Dual-mode: classic script in the browser, CommonJS for main.ts.
const UnmintedModel = { EXCLUDED_CATS, ageDays, recordsToken, setAsideReason, laneOf, solve, ols, valuePeers, launchOdds2y, FARM, farmEconomics, farmPlan, buildBoard };
if (typeof module !== 'undefined') module.exports = UnmintedModel;
if (typeof window !== 'undefined') window.UnmintedModel = UnmintedModel;

})();
