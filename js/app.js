// ============================================================================
// JS/APP.JS — Pengendali Grafik Chart.js, Tabel & Interaksi UI
// Konsep NIM #4: Lab Perbandingan Imputasi (Analis Data)
// Mahasiswa: Inesya Erlita | NIM: H243600314
// ============================================================================

let rawDataset = [];
let imputedStore = {};
let evalStore = {};
let currentSeed = 42;

let chartImputation = null;
let chartError = null;
let chartForecast = null;

const VARS_CONFIG = {
  WT:   { label: 'Muka Air Tanah (WT)', unit: 'm' },
  SM:   { label: 'Kelembapan Tanah (SM)', unit: '%' },
  Rf:   { label: 'Curah Hujan (Rf)', unit: 'mm' },
  Temp: { label: 'Suhu Permukaan (Temp)', unit: '°C' }
};

document.addEventListener('DOMContentLoaded', () => {
  loadRepositoryCSV();
  document.getElementById('csv-upload').addEventListener('change', handleFileUpload);
});

async function loadRepositoryCSV() {
  try {
    const res = await fetch('data/sabangau.csv');
    if (!res.ok) throw new Error('File data/sabangau.csv tidak ditemukan.');
    const text = await res.text();
    initDataset(text, 'data/sabangau.csv (Dataset Bawaan Repositori)');
  } catch (err) {
    const dot = document.getElementById('status-dot');
    dot.className = 'dot err';
    document.getElementById('status-title').textContent = 'Gagal memuat data/sabangau.csv';
    document.getElementById('status-desc').textContent =
      'Pastikan file CSV dosen sudah disimpan di folder data/sabangau.csv dan dijalankan melalui Live Server / Vercel.';
  }
}

function handleFileUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (evt) => initDataset(evt.target.result, `${file.name} (Unggahan Mandiri)`);
  reader.readAsText(file);
}

function initDataset(csvText, sourceName) {
  try {
    rawDataset = AnalysisEngine.parseCSV(csvText);
    document.getElementById('status-dot').className = 'dot ok';
    document.getElementById('status-title').textContent = `Dataset Aktif: ${sourceName}`;
    document.getElementById('status-desc').textContent =
      `${rawDataset.length} baris pengamatan harian berhasil dimuat dan diproses di peramban.`;

    recalculateAll();
    renderAll();
  } catch (err) {
    alert(err.message);
  }
}

function recalculateAll() {
  const maskRatio = Number(document.getElementById('mask-ratio').value || 0.10);
  ['WT', 'SM', 'Rf', 'Temp'].forEach((key, idx) => {
    const series = rawDataset.map(r => r[key]);
    imputedStore[key] = {
      raw: series,
      linear: AnalysisEngine.imputeLinear(series),
      knn: AnalysisEngine.imputeKNN(series, 3),
      ma: AnalysisEngine.imputeMovingAverage(series, 3)
    };
    evalStore[key] = AnalysisEngine.evaluateImputation(series, maskRatio, currentSeed + idx * 19);
  });
}

function onEvaluationChange() {
  if (!rawDataset.length) return;
  recalculateAll();
  renderAll();
}

function randomizeTestSample() {
  currentSeed = Math.floor(Math.random() * 9000) + 100;
  onEvaluationChange();
}

function switchTab(tabId) {
  ['lab', 'proyeksi', 'tabel', 'metodologi'].forEach(id => {
    document.getElementById(`view-${id}`).classList.toggle('hidden', id !== tabId);
    document.getElementById(`tab-${id}`).classList.toggle('active', id === tabId);
  });
}

function renderAll() {
  renderSummaryCards();
  renderLabView();
  renderForecastView();
  renderDataTable();
}

function renderSummaryCards() {
  const container = document.getElementById('summary-cards');
  container.innerHTML = ['WT', 'SM', 'Rf', 'Temp'].map(key => {
    const raw = imputedStore[key].raw;
    const missing = raw.filter(v => v === null).length;
    const pct = ((missing / raw.length) * 100).toFixed(1);
    const bestKey = evalStore[key].bestKey;
    const bestName = bestKey === 'linear' ? 'Interpolasi Linier' : bestKey === 'knn' ? 'k-NN (k=3)' : 'Moving Average';

    return `
      <div class="card">
        <div class="card-desc">${VARS_CONFIG[key].label}</div>
        <div class="stat-value mono">${missing} <span class="stat-missing">hilang (${pct}%)</span></div>
        <div class="stat-best">Metode Terbaik: ${bestName}</div>
      </div>
    `;
  }).join('');
}

function renderLabView() {
  const varKey = document.getElementById('var-select').value;
  const meta = VARS_CONFIG[varKey];
  const dataObj = imputedStore[varKey];
  const evalObj = evalStore[varKey];

  const missingCount = dataObj.raw.filter(v => v === null).length;
  document.getElementById('chart-main-title').textContent = `Deret Waktu ${meta.label} — Data Asli vs Hasil Imputasi`;
  document.getElementById('missing-pill').textContent = `${missingCount} titik hilang dari ${rawDataset.length} hari`;

  // Marker khusus pada posisi titik hilang
  const missingPoints = dataObj.raw.map((v, i) => (v === null ? dataObj.linear[i] : null));

  const datasets = [
    {
      label: `Data Asli (${meta.unit})`,
      data: dataObj.raw,
      borderColor: '#0f172a',
      backgroundColor: '#0f172a',
      borderWidth: 2,
      pointRadius: 2,
      spanGaps: false,
      order: 2
    },
    {
      label: 'Titik Hilang (Terimputasi)',
      data: missingPoints,
      borderColor: '#e11d48',
      backgroundColor: '#e11d48',
      pointStyle: 'triangle',
      pointRadius: 6,
      showLine: false,
      order: 1
    }
  ];

  if (document.getElementById('chk-linear').checked) {
    datasets.push({
      label: 'Interpolasi Linier',
      data: dataObj.linear,
      borderColor: '#2563eb',
      borderDash: [4, 3],
      borderWidth: 1.8,
      pointRadius: 0
    });
  }
  if (document.getElementById('chk-knn').checked) {
    datasets.push({
      label: 'k-NN Temporal (k=3)',
      data: dataObj.knn,
      borderColor: '#059669',
      borderDash: [2, 2],
      borderWidth: 1.8,
      pointRadius: 0
    });
  }
  if (document.getElementById('chk-ma').checked) {
    datasets.push({
      label: 'Moving Average (w=7)',
      data: dataObj.ma,
      borderColor: '#7e22ce',
      borderDash: [6, 3],
      borderWidth: 1.8,
      pointRadius: 0
    });
  }

  const ctxMain = document.getElementById('imputationChart').getContext('2d');
  if (chartImputation) chartImputation.destroy();
  chartImputation = new Chart(ctxMain, {
    type: 'line',
    data: {
      labels: rawDataset.map(r => r.date),
      datasets
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: { ticks: { maxTicksLimit: 12 } },
        y: { title: { display: true, text: `${meta.label} (${meta.unit})` } }
      }
    }
  });

  // Kartu Rekomendasi Terbaik Otomatis
  const bestItem = evalObj.results.find(r => r.key === evalObj.bestKey);
  document.getElementById('best-method-name').textContent = bestItem.name;
  document.getElementById('best-rmse-val').textContent = `${bestItem.rmse.toFixed(4)} ${meta.unit}`;
  document.getElementById('best-mape-val').textContent =
    bestItem.mape !== null ? `${bestItem.mape.toFixed(2)}%` : 'N/A (ada nilai 0)';
  document.getElementById('best-method-reason').textContent =
    `Pada variabel ${meta.label}, metode ${bestItem.name} menghasilkan RMSE terkecil saat diuji pada ${evalObj.testCount} titik valid yang disembunyikan secara acak (Seed #${currentSeed}).`;

  // Tabel Perbandingan Error
  document.getElementById('error-tbody').innerHTML = evalObj.results.map(r => {
    const isBest = r.key === evalObj.bestKey;
    return `
      <tr class="${isBest ? 'row-best' : ''}">
        <td>${r.name}</td>
        <td class="mono">${r.rmse.toFixed(4)}</td>
        <td class="mono">${r.mae.toFixed(4)}</td>
        <td class="mono">${r.mape !== null ? r.mape.toFixed(2) + '%' : 'N/A'}</td>
        <td>${isBest ? '<span class="badge risk-rendah">Terbaik</span>' : 'Pembanding'}</td>
      </tr>
    `;
  }).join('');

  // Grafik Batang RMSE
  const ctxErr = document.getElementById('errorChart').getContext('2d');
  if (chartError) chartError.destroy();
  chartError = new Chart(ctxErr, {
    type: 'bar',
    data: {
      labels: evalObj.results.map(r => r.name),
      datasets: [{
        label: `RMSE (${meta.unit})`,
        data: evalObj.results.map(r => Number(r.rmse.toFixed(4))),
        backgroundColor: evalObj.results.map(r => (r.key === evalObj.bestKey ? '#059669' : '#94a3b8')),
        borderRadius: 6
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { y: { beginAtZero: true } }
    }
  });
}

function renderForecastView() {
  const wtBest = imputedStore.WT[evalStore.WT.bestKey];
  const smBest = imputedStore.SM[evalStore.SM.bestKey];
  const rfBest = imputedStore.Rf[evalStore.Rf.bestKey];

  const last = rawDataset.length - 1;
  const currentRisk = AnalysisEngine.classifyRisk(wtBest[last], smBest[last], rfBest[last]);

  const banner = document.getElementById('risk-banner');
  banner.className = `risk-banner ${currentRisk.cssClass}`;
  document.getElementById('risk-banner-title').textContent = `Status Risiko Hari Terakhir (t = ${rawDataset.length}): ${currentRisk.level.toUpperCase()}`;
  document.getElementById('risk-banner-metrics').textContent =
    `WT: ${wtBest[last].toFixed(3)} m | SM: ${smBest[last].toFixed(1)}% | Rf: ${rfBest[last].toFixed(1)} mm`;
  document.getElementById('risk-banner-action').textContent = currentRisk.action;

  const windowN = Number(document.getElementById('reg-window').value || 14);
  const reg = AnalysisEngine.forecastOLS(wtBest, windowN, 4);

  document.getElementById('reg-equation').textContent =
    `Persamaan OLS (${windowN} hari): WT(x) = ${reg.intercept.toFixed(4)} ${reg.slope >= 0 ? '+' : '-'} ${Math.abs(reg.slope).toFixed(4)}x`;

  document.getElementById('forecast-tbody').innerHTML = reg.forecasts.map((val, i) => {
    const r = AnalysisEngine.classifyRisk(val, smBest[last], 0);
    const breach = val < -0.40;
    return `
      <tr>
        <td><strong>Hari +${i + 1}</strong></td>
        <td class="mono" style="color:${breach ? '#e11d48' : '#0f172a'};font-weight:700">${val.toFixed(3)} m</td>
        <td><span class="badge ${r.cssClass}">${r.level}</span></td>
        <td>${breach ? '<strong style="color:#e11d48">Melewati -0,4 m</strong>' : 'Aman (> -0,4 m)'}</td>
      </tr>
    `;
  }).join('');

  // Grafik Proyeksi 30 hari terakhir + 4 hari ke depan
  const sliceLen = 30;
  const histLabels = rawDataset.slice(-sliceLen).map(r => r.date);
  const histVals = wtBest.slice(-sliceLen);
  const allLabels = [...histLabels, 'Proyeksi +1', 'Proyeksi +2', 'Proyeksi +3', 'Proyeksi +4'];

  const histPlot = [...histVals, null, null, null, null];
  const projPlot = new Array(histVals.length - 1).fill(null);
  projPlot.push(histVals[histVals.length - 1], ...reg.forecasts);

  const ctxF = document.getElementById('forecastChart').getContext('2d');
  if (chartForecast) chartForecast.destroy();
  chartForecast = new Chart(ctxF, {
    type: 'line',
    data: {
      labels: allLabels,
      datasets: [
        {
          label: 'WT Terimputasi (m)',
          data: histPlot,
          borderColor: '#0284c7',
          backgroundColor: '#0284c7',
          borderWidth: 2,
          pointRadius: 2.5
        },
        {
          label: 'Proyeksi Regresi Linier (h=1..4)',
          data: projPlot,
          borderColor: '#d97706',
          backgroundColor: '#d97706',
          borderDash: [5, 4],
          borderWidth: 2.5,
          pointRadius: 5
        },
        {
          label: 'Ambang Kritis PP 57/2016 (-0,40 m)',
          data: new Array(allLabels.length).fill(-0.40),
          borderColor: '#e11d48',
          borderDash: [3, 3],
          borderWidth: 1.5,
          pointRadius: 0
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: { ticks: { maxTicksLimit: 10 } },
        y: { title: { display: true, text: 'Muka Air Tanah (m)' } }
      }
    }
  });
}

function renderDataTable() {
  const filter = document.getElementById('table-filter').value;
  const bestWT = imputedStore.WT[evalStore.WT.bestKey];
  const bestSM = imputedStore.SM[evalStore.SM.bestKey];
  const bestRf = imputedStore.Rf[evalStore.Rf.bestKey];
  const bestTemp = imputedStore.Temp[evalStore.Temp.bestKey];

  const fmt = (rawVal, impVal, dec) =>
    rawVal === null
      ? `<span class="badge risk-ekstrem">HILANG → ${impVal.toFixed(dec)}</span>`
      : rawVal.toFixed(dec);

  document.getElementById('full-tbody').innerHTML = rawDataset.map((r, i) => {
    const isMissing = r.WT === null || r.SM === null || r.Rf === null || r.Temp === null;
    const risk = AnalysisEngine.classifyRisk(bestWT[i], bestSM[i], bestRf[i]);

    if (filter === 'missing' && !isMissing) return '';
    if (filter === 'critical' && bestWT[i] >= -0.40) return '';

    return `
      <tr class="${isMissing ? 'row-missing' : ''}">
        <td>${r.index}</td>
        <td>${r.date}</td>
        <td>${fmt(r.WT, bestWT[i], 3)}</td>
        <td>${fmt(r.SM, bestSM[i], 1)}</td>
        <td>${fmt(r.Rf, bestRf[i], 1)}</td>
        <td>${fmt(r.Temp, bestTemp[i], 1)}</td>
        <td><span class="badge ${risk.cssClass}">${risk.level}</span></td>
      </tr>
    `;
  }).join('');
}

function downloadResultCSV() {
  if (!rawDataset.length) return;
  const bestWT = imputedStore.WT[evalStore.WT.bestKey];
  const bestSM = imputedStore.SM[evalStore.SM.bestKey];
  const bestRf = imputedStore.Rf[evalStore.Rf.bestKey];
  const bestTemp = imputedStore.Temp[evalStore.Temp.bestKey];

  const header = 'No,Tanggal,WT_Asli,WT_Imputasi,SM_Asli,SM_Imputasi,Rf_Asli,Rf_Imputasi,Temp_Asli,Temp_Imputasi,Kelas_Risiko\n';
  const rows = rawDataset.map((r, i) => {
    const risk = AnalysisEngine.classifyRisk(bestWT[i], bestSM[i], bestRf[i]).level;
    return [
      r.index,
      r.date,
      r.WT ?? 'NA',
      bestWT[i].toFixed(4),
      r.SM ?? 'NA',
      bestSM[i].toFixed(2),
      r.Rf ?? 'NA',
      bestRf[i].toFixed(2),
      r.Temp ?? 'NA',
      bestTemp[i].toFixed(2),
      risk
    ].join(',');
  }).join('\n');

  const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'hasil_analisis_gambut_H243600314.csv';
  a.click();
  URL.revokeObjectURL(url);
}