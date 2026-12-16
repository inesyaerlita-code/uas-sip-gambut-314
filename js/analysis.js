// ============================================================================
// JS/ANALYSIS.JS — Mesin Perhitungan W1–W5
// (Parsing CSV, Imputasi Multi-Metode, Uji RMSE/MAPE 10%, Proyeksi h=4, Risiko)
// Mahasiswa: Inesya Erlita | NIM: H243600314
// ============================================================================

const AnalysisEngine = (() => {
  function parseNumberOrNull(val) {
    if (val === undefined || val === null) return null;
    const cleaned = String(val).trim().replace(/^["']|["']$/g, '');
    if (
      cleaned === '' ||
      cleaned.toUpperCase() === 'NA' ||
      cleaned.toUpperCase() === 'NAN' ||
      cleaned.toUpperCase() === 'NULL' ||
      cleaned === '-' ||
      cleaned === '.'
    ) {
      return null;
    }
    const num = Number(cleaned.replace(',', '.'));
    if (Number.isNaN(num) || num <= -900) return null;
    return num;
  }

  function parseCSV(text) {
    const lines = text.trim().split(/\r?\n/).filter(l => l.trim() !== '');
    if (lines.length < 5) throw new Error('File CSV tidak memiliki baris data yang cukup.');

    const delimiter = lines[0].includes(';') ? ';' : ',';
    const headers = lines[0]
      .split(delimiter)
      .map(h => h.trim().replace(/^["']|["']$/g, '').toLowerCase());

    const findCol = (keywords, fallback) => {
      const idx = headers.findIndex(h => keywords.some(k => h === k || h.includes(k)));
      return idx !== -1 ? idx : fallback;
    };

    const dateIdx = findCol(['date', 'tanggal', 'tgl', 'waktu', 'hari', 'day'], 0);
    const wtIdx   = findCol(['wt', 'water_table', 'muka_air', 'tmat', 'gwl', 'mat'], 1);
    const smIdx   = findCol(['sm', 'soil_moisture', 'kelembapan', 'kelembaban', 'moisture'], 2);
    const rfIdx   = findCol(['rf', 'rainfall', 'curah_hujan', 'rain', 'precip'], 3);
    const tempIdx = findCol(['temp', 'temperature', 'suhu', 'lst'], 4);

    const rows = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(delimiter);
      if (cols.length < 2) continue;
      rows.push({
        index: i,
        date: (cols[dateIdx] || `Hari-${i}`).trim().replace(/^["']|["']$/g, ''),
        WT: parseNumberOrNull(cols[wtIdx]),
        SM: parseNumberOrNull(cols[smIdx]),
        Rf: parseNumberOrNull(cols[rfIdx]),
        Temp: parseNumberOrNull(cols[tempIdx])
      });
    }
    return rows;
  }

  // W2.1: Interpolasi Linier (Wajib — adaptasi SciPy interp1d Bab III.H)
  function imputeLinear(arr) {
    const n = arr.length;
    const out = [...arr];
    for (let i = 0; i < n; i++) {
      if (out[i] !== null) continue;
      let left = i - 1;
      while (left >= 0 && arr[left] === null) left--;
      let right = i + 1;
      while (right < n && arr[right] === null) right++;

      if (left >= 0 && right < n) {
        const ratio = (i - left) / (right - left);
        out[i] = arr[left] + ratio * (arr[right] - arr[left]);
      } else if (left >= 0) {
        out[i] = arr[left];
      } else if (right < n) {
        out[i] = arr[right];
      } else {
        out[i] = 0;
      }
    }
    return out;
  }

  // W2.2: k-Nearest Neighbors (k-NN) Temporal Berbobot Invers Jarak (k = 3)
  function imputeKNN(arr, k = 3) {
    const n = arr.length;
    const out = [...arr];
    const valid = [];
    for (let j = 0; j < n; j++) {
      if (arr[j] !== null) valid.push({ idx: j, val: arr[j] });
    }
    if (valid.length === 0) return arr.map(() => 0);

    for (let i = 0; i < n; i++) {
      if (out[i] !== null) continue;
      const neighbors = valid
        .map(pt => ({ dist: Math.abs(i - pt.idx), val: pt.val }))
        .sort((a, b) => a.dist - b.dist)
        .slice(0, k);

      let wSum = 0;
      let vSum = 0;
      neighbors.forEach(nb => {
        const w = 1 / Math.max(nb.dist, 0.5);
        wSum += w;
        vSum += w * nb.val;
      });
      out[i] = vSum / wSum;
    }
    return out;
  }

  // W2.3: Moving Average Jendela Bergerak Lokal (w = 7 / radius 3)
  function imputeMovingAverage(arr, radius = 3) {
    const n = arr.length;
    const out = [...arr];
    for (let i = 0; i < n; i++) {
      if (out[i] !== null) continue;
      let r = radius;
      let vals = [];
      while (vals.length < 2 && r <= n) {
        vals = [];
        for (let j = Math.max(0, i - r); j <= Math.min(n - 1, i + r); j++) {
          if (arr[j] !== null) vals.push(arr[j]);
        }
        r++;
      }
      out[i] = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
    }
    return out;
  }

  // PRNG deterministik agar uji acak 10% dapat direproduksi
  function mulberry32(seed) {
    return function () {
      let t = (seed += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // W3: Evaluasi Hold-Out 10% (RMSE, MAE, MAPE) + Rekomendasi Otomatis
  function evaluateImputation(arr, maskRatio = 0.10, seed = 42) {
    const validIndices = [];
    arr.forEach((v, idx) => {
      if (v !== null) validIndices.push(idx);
    });

    const rng = mulberry32(seed);
    const shuffled = [...validIndices];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    const testCount = Math.max(3, Math.floor(validIndices.length * maskRatio));
    const testIndices = shuffled.slice(0, testCount).sort((a, b) => a - b);

    const masked = [...arr];
    testIndices.forEach(idx => {
      masked[idx] = null;
    });

    const predLinear = imputeLinear(masked);
    const predKNN    = imputeKNN(masked, 3);
    const predMA     = imputeMovingAverage(masked, 3);

    const computeError = (preds) => {
      let sqErr = 0;
      let absErr = 0;
      let pctErr = 0;
      let nonZero = 0;

      testIndices.forEach(idx => {
        const actual = arr[idx];
        const pred = preds[idx];
        const diff = actual - pred;
        sqErr += diff * diff;
        absErr += Math.abs(diff);
        if (Math.abs(actual) > 1e-6) {
          pctErr += Math.abs(diff / actual) * 100;
          nonZero++;
        }
      });

      return {
        rmse: Math.sqrt(sqErr / testIndices.length),
        mae: absErr / testIndices.length,
        mape: nonZero > 0 ? pctErr / nonZero : null
      };
    };

    const results = [
      { key: 'linear', name: 'Interpolasi Linier', ...computeError(predLinear) },
      { key: 'knn',    name: 'k-NN Temporal (k=3)', ...computeError(predKNN) },
      { key: 'ma',     name: 'Moving Average (w=7)', ...computeError(predMA) }
    ];

    const sorted = [...results].sort((a, b) => a.rmse - b.rmse);
    return {
      testCount,
      results,
      bestKey: sorted[0].key
    };
  }

  // W4: Proyeksi h=4 Langkah ke Depan (Regresi Linier Lokal N Titik Terakhir)
  function forecastOLS(series, windowN = 14, steps = 4) {
    const slice = series.slice(-windowN);
    const n = slice.length;
    let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;

    for (let i = 0; i < n; i++) {
      sumX += i;
      sumY += slice[i];
      sumXY += i * slice[i];
      sumXX += i * i;
    }

    const denom = n * sumXX - sumX * sumX;
    const slope = denom !== 0 ? (n * sumXY - sumX * sumY) / denom : 0;
    const intercept = (sumY - slope * sumX) / n;

    const forecasts = [];
    for (let h = 1; h <= steps; h++) {
      forecasts.push(intercept + slope * (n - 1 + h));
    }
    return { slope, intercept, forecasts };
  }

  // W5: Klasifikasi Risiko Kebakaran Gambut (Ambang PP No. 57 Tahun 2016: -0,40 m)
  function classifyRisk(wt, sm, rf) {
    if (wt < -0.55 && sm < 35 && rf < 2) {
      return {
        level: 'Ekstrem',
        cssClass: 'risk-ekstrem',
        action: 'Tetapkan status darurat siaga karhutla, larang total pembukaan lahan, dan jalankan patroli intensif 24 jam.'
      };
    }
    if (wt < -0.40) {
      return {
        level: 'Tinggi',
        cssClass: 'risk-tinggi',
        action: 'Aktifkan pembasahan gambut (rewetting), tutup penuh pintu sekat kanal, dan siagakan regu pemadam desa.'
      };
    }
    if ((wt >= -0.40 && wt <= -0.30) || (wt > -0.30 && sm < 45)) {
      return {
        level: 'Sedang',
        cssClass: 'risk-sedang',
        action: 'Tingkatkan patroli lapangan menjadi 2 kali sehari dan periksa kesiapan pompa air/embung.'
      };
    }
    return {
      level: 'Rendah',
      cssClass: 'risk-rendah',
      action: 'Lakukan pemantauan rutin sensor harian dan catat kondisi sekat kanal secara berkala.'
    };
  }

  return {
    parseCSV,
    imputeLinear,
    imputeKNN,
    imputeMovingAverage,
    evaluateImputation,
    forecastOLS,
    classifyRisk
  };
})();