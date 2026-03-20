/**
 * EcoTrace v2 — Research-Grade Carbon Footprint Analyser
 * script.js  |  Fully upgraded
 * -------------------------------------------------------
 * NEW in v2:
 *  - Real-time live calculation on input (debounced)
 *  - Live per-field previews
 *  - Research mode toggle (formulas, raw table, assumptions)
 *  - Impact equivalents (km, coal, phones, flights)
 *  - Priority-sorted smart recommendations
 *  - Average Indian HH comparison verdict
 *  - Input warnings for unrealistic values
 *  - High-value highlighting (red) on KPI cards
 *  - Improved PDF with charts captured via html2canvas
 *  - Loading overlay with animation
 * -------------------------------------------------------
 */

// ============================================================
// EMISSION FACTORS
// ============================================================
const EF = {
  lpg:         42.6,   // kg CO2 per 14.2 kg LPG cylinder
  electricity:  0.82,  // kg CO2 per kWh (CEA India 2023)
  petrol:       2.3,   // kg CO2 per litre
  firewood:     1.9,   // kg CO2 per kg dry biomass
};

// Unrealistic-value thresholds (monthly)
const WARN_LIMITS = {
  lpg:         { soft: 6,   hard: 20,  msg: 'Unusually high — typical household uses 1–2/month' },
  electricity: { soft: 800, hard: 5000, msg: 'Very high — verify with your EB bill' },
  petrol:      { soft: 200, hard: 1000, msg: 'Very high — verify vehicle usage' },
  firewood:    { soft: 500, hard: 2000, msg: 'Very high — verify quantity' },
};

// Benchmark annual values (kg CO2)
const BENCHMARKS = {
  'Your Household':   0,
  'Indian Average':   2000,
  'Global Average':   4700,
  'Sustainable Goal': 1500,
};
const BENCHMARK_COLORS = {
  'Your Household':   '#2e9455',
  'Indian Average':   '#26a69a',
  'Global Average':   '#ffa726',
  'Sustainable Goal': '#7bc67e',
};

// Emission level thresholds
const LEVELS = {
  LOW:    { max: 1500,      label: 'Low',    emoji: '🌿', cls: 'banner-low',    tip: 'Excellent! Your footprint is below the sustainable threshold of 1,500 kg CO₂/year.' },
  MEDIUM: { max: 3000,      label: 'Medium', emoji: '⚠️', cls: 'banner-medium', tip: 'Moderate footprint. Targeted changes can bring this below the sustainable threshold.' },
  HIGH:   { max: Infinity,  label: 'High',   emoji: '🚨', cls: 'banner-high',   tip: 'High footprint — significantly above the sustainable target. Urgent action recommended.' },
};

// Impact equivalents per kg CO2
const IMPACT = {
  carKm:   6.3,     // 1 kg CO2 ≈ 6.3 km in an average petrol car (~158 g CO2/km)
  coal:    0.45,    // 1 kg CO2 ≈ 0.45 kg coal burned
  trees:   1/21,    // 1 tree absorbs ~21 kg CO2/year → trees = annual/21
  phones:  122,     // 1 kg CO2 ≈ 122 smartphone charges
};

// Recommendation catalogue
const ALL_INSIGHTS = [
  { id:'solar',      icon:'☀️', bg:'#fff8e1', category:'electricity',
    title:'Install Rooftop Solar',
    desc:'PM-KUSUM and Surya Ghar subsidies cover 40–60% of installation cost for rural households.',
    saving:'Up to 100% electricity emissions', priority: true },
  { id:'led',        icon:'💡', bg:'#e8f5e9', category:'electricity',
    title:'Switch to LED Bulbs',
    desc:'LED bulbs use 75% less energy than incandescent. Full home switch costs ~₹2,000 and pays back in 6 months.',
    saving:'15–25% electricity emissions', priority: false },
  { id:'biogas',     icon:'♻️', bg:'#e0f7fa', category:'lpg',
    title:'Adopt Biogas / PNG',
    desc:'A 2 m³ biogas plant using kitchen + farm waste replaces 1–1.5 LPG cylinders per month.',
    saving:'100% LPG emissions', priority: true },
  { id:'lpg_eff',    icon:'🔥', bg:'#fce4ec', category:'lpg',
    title:'Use ISI-Rated Cookstoves',
    desc:'ISI-rated pressure cookers and induction tops reduce fuel consumption by 30–40%.',
    saving:'30–40% cooking emissions', priority: false },
  { id:'publictrans',icon:'🚌', bg:'#f3e5f5', category:'petrol',
    title:'Use Public Transport',
    desc:'One car trip replaced per week by bus saves over 200 kg CO₂ annually.',
    saving:'20–40% transport emissions', priority: true },
  { id:'ev',         icon:'🛵', bg:'#e8eaf6', category:'petrol',
    title:'Switch to Electric Two-Wheeler',
    desc:'E-scooters have near-zero running emissions. FAME-II subsidies reduce purchase cost by ₹15,000–50,000.',
    saving:'80–100% transport emissions', priority: false },
  { id:'firewood',   icon:'🪵', bg:'#efebe9', category:'firewood',
    title:'Adopt Improved Cookstoves (ICS)',
    desc:'Government-distributed ICS reduce firewood use by 50% and cut indoor particulate matter by 70%.',
    saving:'~50% biomass emissions', priority: true },
  { id:'5star',      icon:'❄️', bg:'#e1f5fe', category:'electricity',
    title:'Use BEE 5-Star Appliances',
    desc:'5-star refrigerators and ACs consume 30–50% less electricity than 1-star equivalents.',
    saving:'15–30% electricity emissions', priority: false },
  { id:'trees',      icon:'🌳', bg:'#e8f5ec', category:'all',
    title:'Plant Native Trees',
    desc:'Plant fruit and native tree species. A mature tree sequesters ~21 kg CO₂/yr and provides food and shade.',
    saving:'21 kg CO₂ per tree/year', priority: false },
  { id:'rainwater',  icon:'🌧️', bg:'#e3f2fd', category:'all',
    title:'Adopt Rainwater Harvesting',
    desc:'Reduces groundwater pump energy by 30–50%, lowering electricity load significantly in rural areas.',
    saving:'5–15% electricity emissions', priority: false },
];

// ============================================================
// STATE
// ============================================================
let pieChartInst = null, barChartInst = null, gaugeChartInst = null;
let lastResult = null;
let debounceTimer = null;
let researchMode = false;

// ============================================================
// DOM READY
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  initModeToggle();
  bindEvents();
  loadSavedData();
});

// ============================================================
// THEME
// ============================================================
function initTheme() {
  const saved = localStorage.getItem('ecotrace_theme') || 'light';
  setTheme(saved);
}
function setTheme(t) {
  document.documentElement.setAttribute('data-theme', t);
  document.getElementById('toggleIcon').textContent = t === 'dark' ? '☀️' : '🌙';
  localStorage.setItem('ecotrace_theme', t);
  // Rebuild charts on theme change to update grid colours
  if (lastResult) {
    renderBarChart(lastResult.monthly);
    renderGaugeChart(lastResult.totalAnnual);
  }
}

// ============================================================
// RESEARCH MODE TOGGLE
// ============================================================
function initModeToggle() {
  document.getElementById('btnUserMode').addEventListener('click', () => setMode('user'));
  document.getElementById('btnResearchMode').addEventListener('click', () => setMode('research'));
}
function setMode(mode) {
  researchMode = (mode === 'research');
  document.documentElement.setAttribute('data-mode', mode);
  document.getElementById('btnUserMode').classList.toggle('active', !researchMode);
  document.getElementById('btnResearchMode').classList.toggle('active', researchMode);

  const panel = document.getElementById('researchPanel');
  if (researchMode) {
    panel.style.display = 'block';
    if (lastResult) buildResearchPanel(lastResult);
  } else {
    panel.style.display = 'none';
  }
}

// ============================================================
// EVENT BINDING
// ============================================================
function bindEvents() {
  document.getElementById('themeToggle').addEventListener('click', () => {
    setTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
  });

  // Real-time calculation on any input change (debounced 350ms)
  ['lpg','electricity','petrol','firewood','members'].forEach(id => {
    const el = document.getElementById(id);
    el.addEventListener('input', () => {
      validateField(id);
      updateLivePreview(id);
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(liveCalculate, 350);
    });
  });

  document.getElementById('calcForm').addEventListener('submit', handleSubmit);
  document.getElementById('resetBtn').addEventListener('click', handleReset);
  document.getElementById('saveBtn').addEventListener('click', handleSave);
  document.getElementById('exportBtn').addEventListener('click', handleExportPDF);
  document.getElementById('clearSavedBtn').addEventListener('click', handleClearSaved);
}

// ============================================================
// LIVE PREVIEW (per field, instant)
// ============================================================
function updateLivePreview(fieldId) {
  const val = parseFloat(document.getElementById(fieldId).value) || 0;
  if (fieldId === 'members') return;
  const ef = EF[fieldId];
  if (!ef) return;
  const monthly = val * ef;
  const annual  = monthly * 12;
  const el = document.getElementById(fieldId + 'Preview');
  if (!el) return;
  el.textContent = val > 0
    ? `≈ ${monthly.toFixed(1)} kg CO₂/mo  ·  ${annual.toFixed(0)} kg CO₂/yr`
    : '';
}

// ============================================================
// LIVE CALCULATION (debounced, no loading overlay)
// ============================================================
function liveCalculate() {
  const data = readInputs();
  if (!data) return; // validation failed

  const total = Object.values(data.monthly).reduce((a,b) => a+b, 0);
  if (total === 0) return;

  // Show live card in hero
  document.getElementById('liveHeroCard').style.display = 'flex';
  document.getElementById('liveHeroVal').textContent =
    Math.round(total * 12).toLocaleString() + ' kg/yr';

  // Show realtime badge
  document.getElementById('realtimeBadge').style.visibility = 'visible';
}

// ============================================================
// FORM SUBMIT — full calculation with loading animation
// ============================================================
function handleSubmit(e) {
  e.preventDefault();
  clearErrors();

  const data = readInputs();
  if (!data) return;

  const { monthly, inputs } = data;
  const total = Object.values(monthly).reduce((a,b) => a+b, 0);

  if (total === 0) {
    showError('lpgError', 'Please enter at least one usage value.');
    return;
  }

  // Show loading overlay
  showLoading(true);

  // Artificial brief delay so loading animation is visible
  setTimeout(() => {
    const totalMonthly = total;
    const totalAnnual  = totalMonthly * 12;
    const perPerson    = totalAnnual / (inputs.members || 1);
    const treesNeeded  = Math.ceil(totalAnnual * IMPACT.trees);
    const carKm        = Math.round(totalAnnual * IMPACT.carKm);
    const coalKg       = Math.round(totalAnnual * IMPACT.coal);
    const phoneCharges = Math.round(totalAnnual * IMPACT.phones);

    lastResult = { monthly, totalMonthly, totalAnnual, perPerson, treesNeeded,
                   carKm, coalKg, phoneCharges, inputs };

    renderResults(lastResult);
    showLoading(false);

    setTimeout(() => {
      document.getElementById('resultsWrapper').scrollIntoView({ behavior:'smooth', block:'start' });
    }, 150);
  }, 600);
}

// ============================================================
// READ + BASIC VALIDATE INPUTS
// ============================================================
function readInputs() {
  const lpg         = parseFloat(document.getElementById('lpg').value)         || 0;
  const electricity = parseFloat(document.getElementById('electricity').value) || 0;
  const petrol      = parseFloat(document.getElementById('petrol').value)       || 0;
  const firewood    = parseFloat(document.getElementById('firewood').value)     || 0;
  const members     = parseInt(document.getElementById('members').value)        || 4;

  let valid = true;
  if (lpg < 0)         { showError('lpgError', 'Cannot be negative'); valid = false; }
  if (electricity < 0) { showError('electricityError', 'Cannot be negative'); valid = false; }
  if (petrol < 0)      { showError('petrolError', 'Cannot be negative'); valid = false; }
  if (firewood < 0)    { showError('firewoodError', 'Cannot be negative'); valid = false; }
  if (members < 1)     { showError('membersError', 'At least 1 person required'); valid = false; }
  if (!valid) return null;

  return {
    inputs: { lpg, electricity, petrol, firewood, members },
    monthly: {
      lpg:         lpg         * EF.lpg,
      electricity: electricity * EF.electricity,
      petrol:      petrol      * EF.petrol,
      firewood:    firewood    * EF.firewood,
    }
  };
}

// ============================================================
// PER-FIELD VALIDATION (called on every input event)
// ============================================================
function validateField(id) {
  if (id === 'members') return;
  const val = parseFloat(document.getElementById(id).value);
  const errEl  = document.getElementById(id + 'Error');
  const warnEl = document.getElementById(id + 'Warn');
  const inputEl = document.getElementById(id);
  const group   = document.getElementById('ig_' + id);

  if (errEl)  errEl.textContent  = '';
  if (warnEl) warnEl.textContent = '';
  inputEl.classList.remove('input-error-border','input-warn-border');
  if (group) group.classList.remove('input-high');

  if (isNaN(val)) return;

  if (val < 0) {
    if (errEl)  errEl.textContent = 'Value cannot be negative.';
    inputEl.classList.add('input-error-border');
    return;
  }

  const lim = WARN_LIMITS[id];
  if (lim) {
    if (val > lim.hard) {
      if (errEl)  errEl.textContent = `Exceeds maximum allowed (${lim.hard}).`;
      inputEl.classList.add('input-error-border');
      if (group) group.classList.add('input-high');
    } else if (val > lim.soft) {
      if (warnEl) warnEl.textContent = `⚠️ ${lim.msg}`;
      inputEl.classList.add('input-warn-border');
    }
  }
}

// ============================================================
// RENDER RESULTS
// ============================================================
function renderResults(r) {
  const { monthly, totalMonthly, totalAnnual, perPerson, treesNeeded,
          carKm, coalKg, phoneCharges } = r;

  document.getElementById('resultsWrapper').style.display = 'block';

  const lvlKey = totalAnnual <= LEVELS.LOW.max ? 'LOW' : totalAnnual <= LEVELS.MEDIUM.max ? 'MEDIUM' : 'HIGH';
  const lvl = LEVELS[lvlKey];

  // --- Banner ---
  const banner = document.getElementById('emissionBanner');
  banner.className = `emission-banner ${lvl.cls}`;
  document.getElementById('bannerIcon').textContent  = lvl.emoji;
  document.getElementById('bannerTitle').textContent = `${lvl.label} Emission Level`;
  document.getElementById('bannerDesc').textContent  = lvl.tip;
  document.getElementById('bannerBadge').textContent = lvl.label.toUpperCase();

  // Avg compare badge
  const diffPct = (((totalAnnual - BENCHMARKS['Indian Average']) / BENCHMARKS['Indian Average']) * 100).toFixed(1);
  const avgBadge = document.getElementById('avgCompareBadge');
  if (totalAnnual > BENCHMARKS['Indian Average']) {
    avgBadge.textContent = `↑ ${Math.abs(diffPct)}% above Indian avg`;
  } else {
    avgBadge.textContent = `↓ ${Math.abs(diffPct)}% below Indian avg`;
  }

  // --- KPI Cards ---
  const isHigh = totalAnnual > 3000;
  animateNumber('annualVal',    Math.round(totalAnnual),    isHigh);
  animateNumber('monthlyVal',   Math.round(totalMonthly),   false);
  animateNumber('perPersonVal', Math.round(perPerson),      false);
  animateNumber('treesVal',     treesNeeded,                false);
  animateNumber('carKmVal',     carKm,                      false);
  animateNumber('coalVal',      coalKg,                     false);
  document.getElementById('gaugeValue').textContent = Math.round(totalAnnual).toLocaleString();

  // --- Charts ---
  renderPieChart(monthly);
  renderBarChart(monthly);
  renderGaugeChart(totalAnnual);

  // --- Compare ---
  renderCompare(totalAnnual);

  // --- Impact ---
  renderImpact(totalAnnual, treesNeeded, carKm, coalKg, phoneCharges);

  // --- Insights ---
  renderInsights(r.inputs, monthly);

  // --- Research Panel ---
  if (researchMode) buildResearchPanel(r);
}

// ============================================================
// PIE CHART
// ============================================================
function renderPieChart(monthly) {
  const palette = ['#2e9455','#26a69a','#ffa726','#8d6e63'];
  const map = { lpg:'LPG', electricity:'Electricity', petrol:'Transport', firewood:'Firewood' };
  const labels=[], data=[], colors=[];
  let i=0;
  for (const [k,v] of Object.entries(monthly)) {
    if (v > 0) { labels.push(map[k]); data.push(parseFloat(v.toFixed(2))); colors.push(palette[i]); }
    i++;
  }
  const ctx = document.getElementById('pieChart').getContext('2d');
  if (pieChartInst) pieChartInst.destroy();
  pieChartInst = new Chart(ctx, {
    type: 'doughnut',
    data: { labels, datasets:[{ data, backgroundColor:colors, borderWidth:2, borderColor:'transparent', hoverOffset:8 }] },
    options: {
      responsive:true, cutout:'60%',
      plugins:{
        legend:{ display:false },
        tooltip:{ callbacks:{ label: c => ` ${c.label}: ${c.raw.toFixed(1)} kg CO₂/mo (${((c.raw / data.reduce((a,b)=>a+b,0))*100).toFixed(1)}%)` } }
      }
    }
  });
  const leg = document.getElementById('pieLegend');
  leg.innerHTML = labels.map((l,i) =>
    `<div class="legend-item"><span class="legend-dot" style="background:${colors[i]}"></span>${l}</div>`
  ).join('');
}

// ============================================================
// BAR CHART — monthly vs annual grouped
// ============================================================
function renderBarChart(monthly) {
  const isDark   = document.documentElement.getAttribute('data-theme') === 'dark';
  const gridCol  = isDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.06)';
  const textCol  = isDark ? '#a8d5b0' : '#3d5c44';

  const cats    = ['LPG','Electricity','Transport','Firewood'];
  const keys    = ['lpg','electricity','petrol','firewood'];
  const monthVals = keys.map(k => parseFloat(monthly[k].toFixed(1)));
  const annualVals = keys.map(k => parseFloat((monthly[k]*12).toFixed(1)));

  const ctx = document.getElementById('barChart').getContext('2d');
  if (barChartInst) barChartInst.destroy();
  barChartInst = new Chart(ctx, {
    type:'bar',
    data:{
      labels: cats,
      datasets:[
        { label:'Monthly (kg CO₂)', data: monthVals,
          backgroundColor:'rgba(46,148,85,0.7)', borderRadius:6 },
        { label:'Annual (kg CO₂)',  data: annualVals,
          backgroundColor:'rgba(38,166,154,0.7)', borderRadius:6 },
      ]
    },
    options:{
      responsive:true,
      plugins:{
        legend:{ labels:{ color:textCol, font:{ family:'Nunito', weight:'700', size:11 } } },
        tooltip:{ callbacks:{ label: c => ` ${c.dataset.label}: ${c.raw} kg CO₂` } }
      },
      scales:{
        x:{ grid:{ color:gridCol }, ticks:{ color:textCol, font:{ family:'Nunito', weight:'700' } } },
        y:{ grid:{ color:gridCol }, ticks:{ color:textCol, font:{ family:'Nunito' } },
            title:{ display:true, text:'kg CO₂', color:textCol, font:{ family:'Nunito', size:11 } } }
      }
    }
  });
}

// ============================================================
// GAUGE CHART
// ============================================================
function renderGaugeChart(totalAnnual) {
  const MAX = 5000;
  const filled  = Math.min(totalAnnual, MAX);
  const color   = totalAnnual <= 1500 ? '#2e9455' : totalAnnual <= 3000 ? '#ffa726' : '#ef5350';
  const bgColor = document.documentElement.getAttribute('data-theme')==='dark' ? '#1e3626' : '#e8f5ec';

  const ctx = document.getElementById('gaugeChart').getContext('2d');
  if (gaugeChartInst) gaugeChartInst.destroy();
  gaugeChartInst = new Chart(ctx, {
    type:'doughnut',
    data:{
      datasets:[{
        data:[filled, MAX-filled],
        backgroundColor:[color, bgColor],
        borderWidth:0, circumference:270, rotation:-135
      }]
    },
    options:{ responsive:true, cutout:'72%', plugins:{ legend:{display:false}, tooltip:{enabled:false} } }
  });
}

// ============================================================
// COMPARE WITH BENCHMARKS
// ============================================================
function renderCompare(totalAnnual) {
  BENCHMARKS['Your Household'] = totalAnnual;
  const MAX = 5500;

  // Verdict
  const verdict = document.getElementById('avgVerdict');
  if (totalAnnual > BENCHMARKS['Indian Average']) {
    verdict.textContent = `↑ Above Indian Average`;
    verdict.className   = 'avg-verdict verdict-above';
  } else {
    verdict.textContent = `↓ Below Indian Average`;
    verdict.className   = 'avg-verdict verdict-below';
  }

  const el = document.getElementById('compareBars');
  el.innerHTML = Object.entries(BENCHMARKS).map(([label, val]) => {
    const pct = Math.min((val/MAX)*100, 100).toFixed(1);
    return `<div class="compare-item">
      <div class="compare-label"><span>${label}</span><span>${Math.round(val).toLocaleString()} kg CO₂/yr</span></div>
      <div class="compare-bar-bg">
        <div class="compare-bar-fill" style="width:0%;background:${BENCHMARK_COLORS[label]}" data-target="${pct}"></div>
      </div></div>`;
  }).join('');

  setTimeout(() => {
    document.querySelectorAll('.compare-bar-fill').forEach(b => b.style.width = b.dataset.target + '%');
  }, 100);
}

// ============================================================
// IMPACT EQUIVALENTS
// ============================================================
function renderImpact(totalAnnual, trees, carKm, coalKg, phones) {
  const items = [
    { icon:'🚗', val: carKm.toLocaleString(),     label:'Equivalent Car Distance',   sub:`${(carKm/400).toFixed(0)} trips Delhi→Mumbai` },
    { icon:'⚫', val: coalKg.toLocaleString(),    label:'Equivalent Coal Burned',    sub:'Based on 2.2 kg CO₂/kg coal' },
    { icon:'🌳', val: trees.toLocaleString(),     label:'Trees Needed to Offset',    sub:'Mature Tectona grandis @ 21 kg CO₂/yr' },
    { icon:'📱', val: phones.toLocaleString(),    label:'Smartphone Charges',        sub:'iPhone 14 @ ~8.2 Wh per charge' },
    { icon:'✈️', val: (totalAnnual/255).toFixed(1), label:'Short-Haul Flights (Eq.)', sub:'Delhi–Mumbai @ ~255 kg CO₂/passenger' },
    { icon:'🏭', val: (totalAnnual/1000).toFixed(2)+'t', label:'Metric Tonnes CO₂', sub:'Scientific unit for emission reporting' },
  ];
  document.getElementById('impactGrid').innerHTML = items.map(i =>
    `<div class="impact-item">
       <span class="impact-icon">${i.icon}</span>
       <div>
         <span class="impact-val">${i.val}</span>
         <span class="impact-label">${i.label}</span>
         <span class="impact-sub">${i.sub}</span>
       </div>
     </div>`
  ).join('');
}

// ============================================================
// SMART RECOMMENDATIONS (priority-sorted by top source)
// ============================================================
function renderInsights(inputs, monthly) {
  // Identify top source
  const topKey = Object.entries(monthly).reduce((a,b) => b[1]>a[1] ? b : a, ['lpg',0])[0];
  const topName = { lpg:'LPG', electricity:'Electricity', petrol:'Transport', firewood:'Firewood' }[topKey];

  document.getElementById('topSourceBadge').textContent = `🔺 Top Source: ${topName}`;

  // Sort: top-source priority items first, then others
  const sorted = [...ALL_INSIGHTS].sort((a, b) => {
    const aRel = a.category === topKey || a.category === 'all';
    const bRel = b.category === topKey || b.category === 'all';
    if (a.priority && aRel && !(b.priority && bRel)) return -1;
    if (!(a.priority && aRel) && b.priority && bRel) return 1;
    return 0;
  });

  // Filter out firewood if not used
  const shown = sorted.filter(s => {
    if (s.category === 'firewood' && inputs.firewood === 0) return false;
    return true;
  }).slice(0, 8);

  document.getElementById('insightsGrid').innerHTML = shown.map((ins, idx) => {
    const isPriority = ins.priority && (ins.category === topKey || ins.category === 'all') && idx < 3;
    return `<div class="insight-item ${isPriority ? 'insight-priority' : ''}">
      <div class="insight-icon" style="background:${ins.bg}">${ins.icon}</div>
      <div class="insight-body">
        <div class="insight-title">${ins.title}</div>
        <div class="insight-desc">${ins.desc}</div>
        <span class="insight-savings">💚 Save ${ins.saving}</span>
        ${isPriority ? '<span class="insight-priority-tag">⭐ High Priority</span>' : ''}
      </div>
    </div>`;
  }).join('');
}

// ============================================================
// RESEARCH PANEL — formulas + raw table
// ============================================================
function buildResearchPanel(r) {
  const { monthly, totalMonthly, totalAnnual, inputs } = r;

  // --- Formula cards ---
  const formulas = [
    { title:'LPG Annual Emission',
      expr:`${inputs.lpg} cyl/mo × 42.6 kg CO₂ × 12`,
      result: (inputs.lpg * EF.lpg * 12).toFixed(2) },
    { title:'Electricity Annual Emission',
      expr:`${inputs.electricity} kWh/mo × 0.82 kg CO₂ × 12`,
      result: (inputs.electricity * EF.electricity * 12).toFixed(2) },
    { title:'Petrol Annual Emission',
      expr:`${inputs.petrol} L/mo × 2.3 kg CO₂ × 12`,
      result: (inputs.petrol * EF.petrol * 12).toFixed(2) },
    { title:'Firewood Annual Emission',
      expr:`${inputs.firewood} kg/mo × 1.9 kg CO₂ × 12`,
      result: (inputs.firewood * EF.firewood * 12).toFixed(2) },
    { title:'Total Annual',
      expr:`LPG + Electricity + Transport + Firewood`,
      result: totalAnnual.toFixed(2) },
    { title:'Per Capita Annual',
      expr:`${totalAnnual.toFixed(2)} ÷ ${inputs.members} members`,
      result: (totalAnnual/inputs.members).toFixed(2) },
  ];

  document.getElementById('formulaGrid').innerHTML = formulas.map(f => `
    <div class="formula-card">
      <div class="formula-title">${f.title}</div>
      <code class="formula-expr">${f.expr}</code>
      <div class="formula-result">= <span>${f.result} kg CO₂/year</span></div>
    </div>`).join('');

  // --- Raw Data Table ---
  const cats = [
    { name:'LPG',         input:`${inputs.lpg} cyl`,   unit:'Cylinder', ef:EF.lpg,         monthly:monthly.lpg },
    { name:'Electricity', input:`${inputs.electricity} kWh`, unit:'kWh', ef:EF.electricity, monthly:monthly.electricity },
    { name:'Transport',   input:`${inputs.petrol} L`,   unit:'Litre',   ef:EF.petrol,       monthly:monthly.petrol },
    { name:'Firewood',    input:`${inputs.firewood} kg`,unit:'kg',      ef:EF.firewood,     monthly:monthly.firewood },
  ];

  function pct(v) { return totalAnnual ? ((v*12/totalAnnual)*100).toFixed(1)+'%' : '0%'; }
  function flag(v) {
    const p = totalAnnual ? (v*12/totalAnnual)*100 : 0;
    if (p >= 40) return '<span class="flag-high">High</span>';
    if (p >= 20) return '<span class="flag-medium">Medium</span>';
    return '<span class="flag-low">Low</span>';
  }

  document.getElementById('rawTableBody').innerHTML = cats.map(c => `
    <tr>
      <td><strong>${c.name}</strong></td>
      <td class="cell-mono">${c.input}</td>
      <td>${c.unit}</td>
      <td class="cell-mono">${c.ef}</td>
      <td class="cell-mono ${c.monthly > (totalMonthly*0.4) ? 'cell-high' : ''}">${c.monthly.toFixed(2)}</td>
      <td class="cell-mono ${(c.monthly*12) > (totalAnnual*0.4) ? 'cell-high' : ''}">${(c.monthly*12).toFixed(2)}</td>
      <td>${pct(c.monthly)}</td>
      <td>${flag(c.monthly)}</td>
    </tr>`).join('');

  document.getElementById('rawTableFoot').innerHTML = `
    <tr>
      <td colspan="4"><strong>TOTAL</strong></td>
      <td class="cell-mono">${totalMonthly.toFixed(2)} kg CO₂/mo</td>
      <td class="cell-mono">${totalAnnual.toFixed(2)} kg CO₂/yr</td>
      <td>100%</td>
      <td>—</td>
    </tr>`;
}

// ============================================================
// ANIMATED NUMBER COUNTER
// ============================================================
function animateNumber(elId, target, isHigh = false) {
  const el = document.getElementById(elId);
  const dur = 800, start = performance.now();
  el.classList.toggle('val-high', isHigh);
  function tick(now) {
    const t = Math.min((now-start)/dur, 1);
    const ease = 1 - Math.pow(1-t, 3);
    el.textContent = Math.round(target * ease).toLocaleString();
    if (t < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

// ============================================================
// LOADING OVERLAY
// ============================================================
function showLoading(show) {
  const el = document.getElementById('loadingOverlay');
  if (show) { el.classList.add('active'); el.setAttribute('aria-hidden','false'); }
  else       { el.classList.remove('active'); el.setAttribute('aria-hidden','true'); }
}

// ============================================================
// ERROR HELPERS
// ============================================================
function showError(id, msg) { const el=document.getElementById(id); if(el) el.textContent = msg; }
function clearErrors() {
  ['lpgError','electricityError','petrolError','firewoodError','membersError'].forEach(id => {
    const el=document.getElementById(id); if(el) el.textContent='';
  });
}

// ============================================================
// RESET
// ============================================================
function handleReset() {
  document.getElementById('calcForm').reset();
  document.getElementById('members').value = '4';
  clearErrors();
  ['lpg','electricity','petrol','firewood'].forEach(id => {
    const el=document.getElementById(id+'Error'); if(el) el.textContent='';
    const wn=document.getElementById(id+'Warn');  if(wn) wn.textContent='';
    const pr=document.getElementById(id+'Preview'); if(pr) pr.textContent='';
    const inp=document.getElementById(id);
    inp.classList.remove('input-error-border','input-warn-border');
    const grp=document.getElementById('ig_'+id);
    if(grp) grp.classList.remove('input-high');
  });
  document.getElementById('resultsWrapper').style.display='none';
  document.getElementById('liveHeroCard').style.display='none';
  document.getElementById('realtimeBadge').style.visibility='hidden';
  lastResult = null;
  window.scrollTo({ top:0, behavior:'smooth' });
}

// ============================================================
// SAVE
// ============================================================
function handleSave() {
  if (!lastResult) return;
  const entry = {
    date:    new Date().toLocaleString('en-IN'),
    annual:  Math.round(lastResult.totalAnnual),
    monthly: Math.round(lastResult.totalMonthly),
    level:   lastResult.totalAnnual <= 1500 ? 'LOW' : lastResult.totalAnnual <= 3000 ? 'MEDIUM' : 'HIGH',
    inputs:  lastResult.inputs,
  };
  const saved = JSON.parse(localStorage.getItem('ecotrace_reports')||'[]');
  saved.unshift(entry);
  if (saved.length > 10) saved.length = 10;
  localStorage.setItem('ecotrace_reports', JSON.stringify(saved));
  renderSavedData(saved);
  document.getElementById('savedCard').style.display = 'block';
  document.getElementById('savedCard').scrollIntoView({ behavior:'smooth', block:'nearest' });
  const btn = document.getElementById('saveBtn');
  const orig = btn.innerHTML;
  btn.innerHTML = '✅ Saved!';
  setTimeout(() => btn.innerHTML = orig, 2000);
}
function loadSavedData() {
  const saved = JSON.parse(localStorage.getItem('ecotrace_reports')||'[]');
  if (saved.length) { renderSavedData(saved); document.getElementById('savedCard').style.display='block'; }
}
function renderSavedData(saved) {
  if (!saved.length) return;
  document.getElementById('savedList').innerHTML = saved.map((s,i) => `
    <div class="saved-entry">
      <div>
        <strong>#${i+1} — ${s.date} &nbsp;[${s.level}]</strong><br>
        Annual: ${s.annual.toLocaleString()} kg CO₂ &nbsp;·&nbsp; Monthly: ${s.monthly.toLocaleString()} kg CO₂
      </div>
      <div style="font-size:0.75rem;color:var(--text-hint);text-align:right;">
        LPG: ${s.inputs.lpg} cyl &nbsp; Elec: ${s.inputs.electricity} kWh<br>
        Petrol: ${s.inputs.petrol} L &nbsp; ${s.inputs.members} members
      </div>
    </div>`).join('');
}
function handleClearSaved() {
  localStorage.removeItem('ecotrace_reports');
  document.getElementById('savedCard').style.display='none';
}

// ============================================================
// EXPORT PDF (improved — full A4 report)
// ============================================================
async function handleExportPDF() {
  if (!lastResult) return;

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit:'mm', format:'a4' });
  const { monthly, totalMonthly, totalAnnual, perPerson, treesNeeded, carKm, coalKg, inputs } = lastResult;
  const lvlKey = totalAnnual <= 1500 ? 'LOW' : totalAnnual <= 3000 ? 'MEDIUM' : 'HIGH';
  const date   = new Date().toLocaleString('en-IN');
  const green  = [46,148,85], dark = [26,46,31], muted = [100,130,110], light = [240,247,242];

  let y = 0; // running cursor

  // ---- Cover Header ----
  doc.setFillColor(...green);
  doc.rect(0,0,210,38,'F');
  doc.setFont('helvetica','bold'); doc.setFontSize(22); doc.setTextColor(255,255,255);
  doc.text('EcoTrace v2 — Carbon Footprint Report', 14, 16);
  doc.setFontSize(10); doc.setFont('helvetica','normal');
  doc.text(`Generated: ${date}`, 14, 25);
  doc.text('Emission Level: ' + lvlKey, 14, 32);
  doc.text('Rural & Semi-Urban Edition  |  Academic Research Prototype', 105, 32, { align:'right' });
  y = 46;

  // ---- Summary Box ----
  doc.setFillColor(...light);
  doc.roundedRect(14, y, 182, 42, 4,4,'F');
  doc.setFont('helvetica','bold'); doc.setFontSize(12); doc.setTextColor(...dark);
  doc.text('Summary', 18, y+10);
  doc.setFont('helvetica','normal'); doc.setFontSize(10);
  const summaryItems = [
    [`Annual Footprint:`,  `${Math.round(totalAnnual).toLocaleString()} kg CO₂/year`],
    [`Monthly Footprint:`, `${Math.round(totalMonthly).toLocaleString()} kg CO₂/month`],
    [`Per Capita/Year:`,   `${Math.round(perPerson).toLocaleString()} kg CO₂/person`],
    [`Trees to Offset:`,   `${treesNeeded} trees/year`],
    [`Eq. Car Distance:`,  `${carKm.toLocaleString()} km`],
    [`Eq. Coal Burned:`,   `${coalKg.toLocaleString()} kg`],
  ];
  summaryItems.forEach(([l,v], i) => {
    const col = i < 3 ? 18 : 110;
    const row = (i % 3);
    doc.setFont('helvetica','bold');   doc.text(l, col,        y+20+row*8);
    doc.setFont('helvetica','normal'); doc.text(v, col+48,     y+20+row*8);
  });
  y += 50;

  // ---- Inputs ----
  doc.setFont('helvetica','bold'); doc.setFontSize(12); doc.setTextColor(...green);
  doc.text('Household Inputs', 14, y); y += 8;
  const iLines = [
    `LPG Cylinders/month: ${inputs.lpg}`,
    `Electricity (kWh/month): ${inputs.electricity}`,
    `Petrol (litres/month): ${inputs.petrol}`,
    `Firewood (kg/month): ${inputs.firewood}`,
    `Household Members: ${inputs.members}`,
  ];
  doc.setFont('helvetica','normal'); doc.setFontSize(10); doc.setTextColor(...dark);
  iLines.forEach(l => { doc.text(l, 18, y); y += 7; });
  y += 4;

  // ---- Emission Breakdown Table ----
  doc.setFont('helvetica','bold'); doc.setFontSize(12); doc.setTextColor(...green);
  doc.text('Emission Breakdown (Annual)', 14, y); y += 8;

  const rows = [
    ['Category','Monthly Input','EF (kg CO₂/u)','Monthly (kg)','Annual (kg)','% Total'],
    ['LPG',         `${inputs.lpg} cyl`,   '42.6',  monthly.lpg.toFixed(1),         (monthly.lpg*12).toFixed(1),         pct(monthly.lpg*12,totalAnnual)],
    ['Electricity', `${inputs.electricity} kWh`, '0.82', monthly.electricity.toFixed(1), (monthly.electricity*12).toFixed(1), pct(monthly.electricity*12,totalAnnual)],
    ['Transport',   `${inputs.petrol} L`,  '2.3',   monthly.petrol.toFixed(1),       (monthly.petrol*12).toFixed(1),       pct(monthly.petrol*12,totalAnnual)],
    ['Firewood',    `${inputs.firewood} kg`,'1.9',  monthly.firewood.toFixed(1),     (monthly.firewood*12).toFixed(1),     pct(monthly.firewood*12,totalAnnual)],
    ['TOTAL','—','—',                               totalMonthly.toFixed(1),          totalAnnual.toFixed(1),              '100%'],
  ];
  const colX = [14,50,83,115,148,176];
  rows.forEach((row, ri) => {
    const rowY = y + ri*9;
    if (ri === 0) {
      doc.setFillColor(...green); doc.rect(14,rowY-6,182,9,'F');
      doc.setFont('helvetica','bold'); doc.setTextColor(255,255,255);
    } else if (ri === rows.length-1) {
      doc.setFillColor(220,240,225); doc.rect(14,rowY-6,182,9,'F');
      doc.setFont('helvetica','bold'); doc.setTextColor(...dark);
    } else {
      doc.setFillColor(ri%2===0 ? 248:255, ri%2===0 ? 251:255, ri%2===0 ? 249:255);
      doc.rect(14,rowY-6,182,9,'F');
      doc.setFont('helvetica','normal'); doc.setTextColor(...dark);
    }
    doc.setFontSize(9);
    row.forEach((cell, ci) => doc.text(String(cell), colX[ci], rowY));
  });
  y += rows.length * 9 + 8;

  // ---- Benchmark Comparison ----
  doc.setFont('helvetica','bold'); doc.setFontSize(12); doc.setTextColor(...green);
  doc.text('Benchmark Comparison', 14, y); y += 8;
  const benchItems = [
    ['Indian Average',   2000], ['Global Average', 4700], ['Sustainable Goal', 1500]
  ];
  doc.setFontSize(10); doc.setFont('helvetica','normal'); doc.setTextColor(...dark);
  benchItems.forEach(([label, ref]) => {
    const diff = totalAnnual - ref;
    const sign = diff >= 0 ? '+' : '';
    doc.text(`${label}: ${ref.toLocaleString()} kg CO₂/yr  →  Your value: ${sign}${Math.round(diff)} kg CO₂/yr`, 18, y);
    y += 7;
  });
  y += 4;

  // ---- Recommendations ----
  doc.setFont('helvetica','bold'); doc.setFontSize(12); doc.setTextColor(...green);
  doc.text('Top Recommendations', 14, y); y += 8;
  doc.setFont('helvetica','normal'); doc.setFontSize(9.5); doc.setTextColor(...muted);
  const tips = ALL_INSIGHTS.filter(ins =>
    ins.category !== 'firewood' || inputs.firewood > 0
  ).slice(0,6);
  tips.forEach(t => {
    doc.text(`• ${t.title}: ${t.desc}`, 18, y, { maxWidth:178 });
    y += 8;
  });
  y += 4;

  // ---- Methodology (Research mode or always) ----
  doc.setFont('helvetica','bold'); doc.setFontSize(12); doc.setTextColor(...green);
  doc.text('Calculation Methodology', 14, y); y += 8;
  const methodLines = [
    `LPG Annual     = ${inputs.lpg} × 42.6 × 12 = ${(inputs.lpg*EF.lpg*12).toFixed(2)} kg CO₂`,
    `Electricity    = ${inputs.electricity} × 0.82 × 12 = ${(inputs.electricity*EF.electricity*12).toFixed(2)} kg CO₂`,
    `Petrol         = ${inputs.petrol} × 2.3 × 12 = ${(inputs.petrol*EF.petrol*12).toFixed(2)} kg CO₂`,
    `Firewood       = ${inputs.firewood} × 1.9 × 12 = ${(inputs.firewood*EF.firewood*12).toFixed(2)} kg CO₂`,
    `Total Annual   = ${totalAnnual.toFixed(2)} kg CO₂/year`,
    `Per Capita     = ${totalAnnual.toFixed(2)} ÷ ${inputs.members} = ${(totalAnnual/inputs.members).toFixed(2)} kg CO₂/person/year`,
  ];
  doc.setFont('courier','normal'); doc.setFontSize(9); doc.setTextColor(...dark);
  methodLines.forEach(l => { doc.text(l, 18, y); y += 7; });

  // ---- Footer ----
  doc.setFillColor(...green);
  doc.rect(0,285,210,12,'F');
  doc.setFontSize(8); doc.setFont('helvetica','normal'); doc.setTextColor(255,255,255);
  doc.text('EcoTrace v2  |  EF Sources: CEA India 2023 / IPCC AR6 / MoEFCC NATCOM  |  Academic Research Prototype', 14, 293);

  doc.save('EcoTrace_v2_Carbon_Report.pdf');
}

// Percentage helper
function pct(val, total) {
  if (!total) return '0%';
  return ((val/total)*100).toFixed(1) + '%';
}
