import {
  state,
  COLUMNS,
  addCar,
  updateCar,
  removeCar,
  getCar,
  replaceCars,
  uniqueMakers,
  filteredCars,
  computeStats,
  fullName,
  formatMoney,
  msrpRub,
  parseMsrp,
  carRate,
  daysOwned,
  monthSeries,
  DEFAULT_RATE,
} from './data.js';
import { SEED_CARS } from './seed.js';

const $ = (s) => document.querySelector(s);

const form = $('#carForm');
const tbody = $('#tbody');

// ---------- Утилиты ----------
function escapeHtml(s) {
  return String(s).replace(
    /[&<>"']/g,
    (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m])
  );
}

function formatDate(d) {
  if (!d) return '—';
  const [y, m, day] = String(d).split('-');
  if (!y || !m || !day) return d;
  return `${day}.${m}.${y}`;
}

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), 2200);
}

function confirmDialog(msg) {
  return new Promise((resolve) => {
    const overlay = $('#modal');
    $('#modalMsg').textContent = msg;
    overlay.classList.remove('hidden');
    const yes = $('#modalYes');
    const no = $('#modalNo');
    const done = (val) => {
      overlay.classList.add('hidden');
      yes.removeEventListener('click', onYes);
      no.removeEventListener('click', onNo);
      resolve(val);
    };
    function onYes() { done(true); }
    function onNo() { done(false); }
    yes.addEventListener('click', onYes);
    no.addEventListener('click', onNo);
  });
}

function download(content, filename, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function plural(n, one, few, many) {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

// ---------- Рендер ----------
function renderCards() {
  const s = computeStats();
  const diff = s.vsMsrp.diff;
  const diffStr = s.vsMsrp.count
    ? (diff > 0 ? '+' : '') + formatMoney(diff)
    : '—';
  const items = [
    { label: 'Всего машинок', value: s.total },
    { label: 'Потрачено всего', value: formatMoney(s.totalSpent) },
    { label: 'Средняя цена', value: formatMoney(Math.round(s.avg)) },
    { label: 'За текущий месяц', value: formatMoney(s.spentThisMonth) },
    { label: 'За 30 дней', value: formatMoney(s.spentLast30) },
    { label: 'MSRP всего (по курсу)', value: s.msrpTotalRub ? formatMoney(s.msrpTotalRub) : '—' },
    {
      label: `Оплата vs MSRP (${s.vsMsrp.count} шт)`,
      value: diffStr,
      cls: diff > 0 ? 'diff-pos' : 'diff-neg',
    },
    {
      label: s.oldest ? `Самая старая: ${escapeHtml(fullName(s.oldest.car))}` : 'Самая старая',
      value: s.oldest ? `${s.oldest.days} ${plural(s.oldest.days, 'день', 'дня', 'дней')}` : '—',
    },
    {
      label: s.newest ? `Самая новая: ${escapeHtml(fullName(s.newest.car))}` : 'Самая новая',
      value: s.newest ? `${s.newest.days} ${plural(s.newest.days, 'день', 'дня', 'дней')}` : '—',
    },
    { label: 'Машинок 1:18', value: (s.byScale['1:18'] || {}).count || 0 },
    { label: 'Машинок 1:64', value: (s.byScale['1:64'] || {}).count || 0 },
  ];
  $('#cards').innerHTML = items
    .map(
      (i) =>
        `<div class="card"><div class="card-value ${i.cls || ''}">${i.value}</div><div class="card-label">${i.label}</div></div>`
    )
    .join('');
}

// ---------- Диаграммы ----------
// Вертикальные бары через SVG: подписи не наезжают друг на друга, значения сверху
function barChart(title, rows, money) {
  if (!rows.length) {
    return `<div class="chart-box"><h3>${escapeHtml(title)}</h3><p class="empty">Нет данных за выбранный период.</p></div>`;
  }
  const W = 640, H = 260;
  const padL = 8, padR = 8, padT = 30, padB = 26;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;
  const max = Math.max(...rows.map((r) => r.value), 1);
  const step = chartW / rows.length;
  const barW = Math.min(step * 0.62, 46);

  const parts = rows.map((r, i) => {
    const x = padL + step * i + (step - barW) / 2;
    const h = Math.max(2, Math.round((r.value / max) * chartH));
    const y = padT + chartH - h;
    const val = money ? formatMoney(r.value) : String(r.value);
    const valSvg = r.value > 0
      ? `<text x="${(x + barW / 2).toFixed(1)}" y="${y - 7}" text-anchor="middle" class="svg-val">${escapeHtml(val)}</text>`
      : '';
    return `<rect x="${x.toFixed(1)}" y="${y}" width="${barW.toFixed(1)}" height="${h}" rx="4" class="svg-bar"></rect>
      <text x="${(x + barW / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle" class="svg-label">${escapeHtml(r.label)}</text>
      ${valSvg}`;
  });

  return `<div class="chart-box"><h3>${escapeHtml(title)}</h3>
    <svg viewBox="0 0 ${W} ${H}" class="svg-chart" role="img" aria-label="${escapeHtml(title)}">
      ${parts.join('')}
    </svg>
  </div>`;
}

// Горизонтальные бары — для категорий с длинными названиями (магазины, производители)
function hBarChart(title, rows, money) {
  const max = Math.max(...rows.map((r) => r.value), 0);
  const rowsHtml = rows
    .map((r) => {
      const w = max > 0 ? Math.max(2, Math.round((r.value / max) * 100)) : 0;
      const val = money ? formatMoney(r.value) : String(r.value);
      return `<div class="hbar-row">
        <div class="hbar-label" title="${escapeHtml(r.label)}">${escapeHtml(r.label)}</div>
        <div class="hbar-track"><div class="hbar" style="width:${w}%"></div></div>
        <div class="hbar-val">${val}</div>
      </div>`;
    })
    .join('');
  return `<div class="chart-box"><h3>${escapeHtml(title)}</h3><div class="hbars">${rowsHtml}</div></div>`;
}

function renderCharts() {
  const el = $('#charts');
  const cfg = state.charts;
  const s = computeStats();
  const boxes = [];

  if (cfg.monthly.on) {
    const from = cfg.monthly.from, to = cfg.monthly.to;
    const series = monthSeries(from, to);
    const label = from || to ? `${from ? formatDate(from) : 'нач.'} — ${to ? formatDate(to) : 'сегодня'}` : 'весь период';
    boxes.push(barChart(`Траты по месяцам (${label})`, series.map((m) => ({ label: m.label, value: m.sum })), true));
  }

  const scaleCountRows = Object.entries(s.byScale).map(([k, v]) => ({ label: k, value: v.count }));
  if (cfg.scaleCount.on && scaleCountRows.length) {
    boxes.push(hBarChart('Количество машин по масштабу', scaleCountRows, false));
  }

  const scaleSumRows = Object.entries(s.byScale).map(([k, v]) => ({ label: k, value: Math.round(v.sum) }));
  if (cfg.scaleSum.on && scaleSumRows.length) {
    boxes.push(hBarChart('Траты по масштабу', scaleSumRows, true));
  }

  const storeRows = Object.entries(s.byStore).map(([k, v]) => ({ label: k, value: Math.round(v.sum) }));
  if (cfg.store.on && storeRows.length) {
    boxes.push(hBarChart('Траты по месту покупки', storeRows, true));
  }

  const makerRows = Object.entries(s.byMaker).map(([k, v]) => ({ label: k, value: Math.round(v.sum) }));
  if (cfg.maker.on && makerRows.length) {
    boxes.push(hBarChart('Траты по производителю', makerRows, true));
  }

  const makerCountRows = Object.entries(s.byMaker).map(([k, v]) => ({ label: k, value: v.count }));
  if (cfg.makerCount && cfg.makerCount.on && makerCountRows.length) {
    boxes.push(hBarChart('Количество машинок по производителю', makerCountRows, false));
  }

  const storeCountRows = Object.entries(s.byStore).map(([k, v]) => ({ label: k, value: v.count }));
  if (cfg.storeCount && cfg.storeCount.on && storeCountRows.length) {
    boxes.push(hBarChart('Количество заказов по месту покупки', storeCountRows, false));
  }

  el.innerHTML = boxes.length
    ? `<div class="charts-grid">${boxes.join('')}</div>`
    : '<p class="empty">Все диаграммы выключены — включи выше.</p>';

  // Синхронизация чекбоксов
  document.querySelectorAll('[data-chart]').forEach((cb) => {
    cb.checked = cfg[cb.dataset.chart].on;
  });
}

function renderMakerOptions() {
  const sel = $('#makerFilter');
  const cur = sel.value;
  const makers = uniqueMakers();
  sel.innerHTML =
    '<option value="all">Все производители</option>' +
    makers.map((b) => `<option value="${escapeHtml(b)}">${escapeHtml(b)}</option>`).join('');
  sel.value = makers.includes(cur) ? cur : 'all';
}

// ---------- Реестр (таблица с настраиваемыми столбцами) ----------
function cellHtml(c, key) {
  switch (key) {
    case 'make': {
      const notes = [];
      if (c.color) notes.push(c.color);
      if (c.received) notes.push('получена ' + formatDate(c.received));
      return `<div class="car-name">${escapeHtml(fullName(c))}</div>` +
        (notes.length ? `<div class="car-notes">${escapeHtml(notes.join(' · '))}</div>` : '');
    }
    case 'color': return escapeHtml(c.color || '—');
    case 'maker': return escapeHtml(c.maker || '—');
    case 'scale': return `<span class="scale-badge">${escapeHtml(c.scale || '—')}</span>`;
    case 'price': {
      let html = `<span class="money">${formatMoney(c.price)}</span>`;
      if (c.msrp && msrpRub(c) > 0) {
        const m = msrpRub(c);
        const d = c.price - m;
        const cls = d > 0 ? 'diff-pos' : 'diff-neg';
        html += `<div class="car-notes">MSRP ${escapeHtml(c.msrp)} ≈ ${formatMoney(m)} · <span class="${cls}">${d > 0 ? 'переплата +' : 'ниже на '}${formatMoney(Math.abs(d))}</span></div>`;
      } else if (c.msrp) {
        html += '<div class="car-notes">MSRP неизвестен</div>';
      }
      return html;
    }
    case 'msrp': return escapeHtml(c.msrp || '—');
    case 'date': return formatDate(c.date);
    case 'received': return formatDate(c.received);
    case 'store': return escapeHtml(c.store || '—');
    case 'case': return c.inCase === 'Нет' ? '🚫 Нет' : '✅ Да';
    case 'rate': return Number(c.rate) > 0 ? `${c.rate} ₽/$` : '—';
    case 'days': {
      const d = daysOwned(c);
      return d === null ? '—' : `${d} ${plural(d, 'день', 'дня', 'дней')}`;
    }
    case 'mods': return escapeHtml(c.mods || '—');
    default: return '';
  }
}

function renderColChecks() {
  $('#colChecks').innerHTML = COLUMNS
    .map(
      (c) =>
        `<label class="col-check"><input type="checkbox" data-col="${c.key}" ${state.columns.includes(c.key) ? 'checked' : ''}> ${escapeHtml(c.label)}</label>`
    )
    .join('');
}

function renderTable() {
  // Заголовок
  const cols = COLUMNS.filter((c) => state.columns.includes(c.key));
  $('#theadRow').innerHTML =
    '<th>#</th>' +
    cols.map((c) => `<th>${escapeHtml(c.label)}</th>`).join('') +
    '<th></th>';

  const list = filteredCars();
  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="${cols.length + 2}" class="empty">Ничего не найдено. Измени фильтры или добавь машинку.</td></tr>`;
    return;
  }
  tbody.innerHTML = list
    .map(
      (c, i) => `
    <tr data-id="${c.id}" class="row-click">
      <td>${i + 1}</td>
      ${cols.map((col) => `<td>${cellHtml(c, col.key)}</td>`).join('')}
      <td class="actions">
        <button class="icon edit" title="Редактировать">✏️</button>
        <button class="icon del" title="Удалить">🗑️</button>
      </td>
    </tr>`
    )
    .join('');
}

function render() {
  renderCards();
  renderCharts();
  renderMakerOptions();
  renderTable();
  schedulePush();
}

// ---------- Форма (сворачиваемая) ----------
function readForm() {
  return {
    make: $('#fMake').value.trim(),
    model: $('#fModel').value.trim(),
    color: $('#fColor').value.trim(),
    maker: $('#fMaker').value.trim(),
    scale: $('#fScale').value,
    price: Number($('#fPrice').value) || 0,
    msrp: $('#fMsrp').value.trim(),
    date: $('#fDate').value,
    received: $('#fReceived').value,
    store: $('#fStore').value.trim(),
    inCase: $('#fCase').value,
    mods: $('#fMods').value.trim(),
    rate: Number($('#fRate').value) || 0,
  };
}

function resetForm() {
  form.reset();
  $('#fDate').value = new Date().toISOString().slice(0, 10);
  state.editingId = null;
  $('#submitBtn').textContent = 'Добавить';
  $('#cancelBtn').classList.add('hidden');
}

function openForm() {
  form.classList.remove('hidden');
  $('#formToggle').setAttribute('aria-expanded', 'true');
  $('#formToggle').classList.add('open');
}

function closeForm() {
  form.classList.add('hidden');
  $('#formToggle').setAttribute('aria-expanded', 'false');
  $('#formToggle').classList.remove('open');
}

$('#formToggle').addEventListener('click', () => {
  form.classList.contains('hidden') ? openForm() : closeForm();
});

function startEdit(id) {
  const c = getCar(id);
  if (!c) return;
  closeDetail();
  state.editingId = id;
  $('#fMake').value = c.make || '';
  $('#fModel').value = c.model || '';
  $('#fColor').value = c.color || '';
  $('#fMaker').value = c.maker || '';
  $('#fScale').value = c.scale || '1:64';
  $('#fPrice').value = c.price;
  $('#fMsrp').value = c.msrp || '';
  $('#fDate').value = c.date || '';
  $('#fReceived').value = c.received || '';
  $('#fStore').value = c.store || '';
  $('#fCase').value = c.inCase || 'Да';
  $('#fRate').value = c.rate || '';
  $('#fRate').placeholder = String(DEFAULT_RATE);
  $('#fMods').value = c.mods || '';
  $('#submitBtn').textContent = 'Сохранить';
  $('#cancelBtn').classList.remove('hidden');
  openForm();
  form.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const data = readForm();
  if (!data.make && !data.model) return toast('Укажи марку и модель');
  if (!data.date) return toast('Укажи дату покупки');
  if (data.price <= 0) return toast('Укажи цену');
  if (data.msrp && data.rate <= 0) return toast('Указан MSRP — укажи курс USD, ₽ (с cbr.ru на дату покупки)');

  if (state.editingId) {
    updateCar(state.editingId, data);
    toast('Изменения сохранены');
  } else {
    addCar(data);
    toast('Машинка добавлена 🏁');
  }
  resetForm();
  closeForm();
  render();
});

$('#cancelBtn').addEventListener('click', () => {
  resetForm();
  closeForm();
});

// ---------- Детальная карточка ----------
let detailId = null;

function openDetail(id) {
  const c = getCar(id);
  if (!c) return;
  detailId = id;

  const rows = [
    ['Марка', c.make || '—'],
    ['Модель', c.model || '—'],
    ['Цвет / вариант', c.color || '—'],
    ['Производитель модели', c.maker || '—'],
    ['Масштаб', c.scale || '—'],
    ['Цена (уплачено)', formatMoney(c.price)],
    ['MSRP', c.msrp ? `${c.msrp} ≈ ${msrpRub(c) > 0 ? formatMoney(msrpRub(c)) : '?'}` : 'неизвестен'],
    ...(msrpRub(c) > 0 ? [['Курс на дату покупки', `${carRate(c)} ₽/$ (ЦБ РФ)`]] : []),
    ['Дата покупки', formatDate(c.date)],
    ['Дата получения', c.received ? formatDate(c.received) : '—'],
    ['Куплена в', c.store || '—'],
    ['Под кейсом', c.inCase === 'Нет' ? '🚫 Нет' : '✅ Да'],
    ['Модификации', c.mods || '—'],
  ];

  // Сравнение с MSRP (по курсу на дату покупки)
  const msrpVal = parseMsrp(c.msrp);
  if (msrpVal > 0) {
    const m = Math.round(msrpVal * carRate(c));
    const d = c.price - m;
    rows.push([
      'Оплата vs MSRP',
      `<span class="${d > 0 ? 'diff-pos' : 'diff-neg'}">${d > 0 ? 'переплата +' : 'ниже на '}${formatMoney(Math.abs(d))}</span>`,
    ]);
  }

  // Дней владения
  const d = daysOwned(c);
  if (d !== null) {
    let owned = `${d} ${plural(d, 'день', 'дня', 'дней')} с покупки`;
    if (c.received) {
      const recvDays = daysOwned({ date: c.received });
      owned += `; в кейсе/руках — ${recvDays} ${plural(recvDays, 'день', 'дня', 'дней')}`;
    }
    rows.push(['Владение', owned]);
  }

  $('#detailBody').innerHTML =
    `<h2>${escapeHtml(fullName(c))} ${c.color ? `<span class="detail-color">${escapeHtml(c.color)}</span>` : ''}</h2>` +
    '<table class="detail-table">' +
    rows
      .map(([k, v]) => `<tr><th>${escapeHtml(k)}</th><td>${v.startsWith('<span') ? v : escapeHtml(v)}</td></tr>`)
      .join('') +
    '</table>';

  $('#detailModal').classList.remove('hidden');
}

function closeDetail() {
  detailId = null;
  $('#detailModal').classList.add('hidden');
}

$('#detailClose').addEventListener('click', closeDetail);
$('#detailModal').addEventListener('click', (e) => {
  if (e.target === $('#detailModal')) closeDetail();
});
$('#detailEdit').addEventListener('click', () => {
  if (detailId) startEdit(detailId);
});
$('#detailDel').addEventListener('click', async () => {
  if (!detailId) return;
  const c = getCar(detailId);
  const ok = await confirmDialog(`Удалить «${c ? fullName(c) : ''}»?`);
  if (ok) {
    removeCar(detailId);
    closeDetail();
    render();
    toast('Удалено');
  }
});

// ---------- Клик по строке ----------
tbody.addEventListener('click', async (e) => {
  const row = e.target.closest('tr');
  if (!row || !row.dataset.id) return;
  const id = row.dataset.id;

  if (e.target.closest('.edit')) {
    startEdit(id);
  } else if (e.target.closest('.del')) {
    const c = getCar(id);
    const ok = await confirmDialog(`Удалить «${c ? fullName(c) : ''}»?`);
    if (ok) {
      removeCar(id);
      if (state.editingId === id) resetForm();
      render();
      toast('Удалено');
    }
  } else {
    openDetail(id);
  }
});

// ---------- Фильтры ----------
$('#search').addEventListener('input', (e) => {
  state.filters.search = e.target.value;
  renderTable();
});
$('#scaleFilter').addEventListener('change', (e) => {
  state.filters.scale = e.target.value;
  renderTable();
});
$('#makerFilter').addEventListener('change', (e) => {
  state.filters.maker = e.target.value;
  renderTable();
});
$('#sort').addEventListener('change', (e) => {
  state.filters.sort = e.target.value;
  renderTable();
});

// ---------- Столбцы ----------
$('#colsBtn').addEventListener('click', () => {
  $('#colPanel').classList.toggle('hidden');
});
$('#colChecks').addEventListener('change', (e) => {
  const cb = e.target.closest('input[data-col]');
  if (!cb) return;
  const key = cb.dataset.col;
  if (cb.checked && !state.columns.includes(key)) state.columns.push(key);
  if (!cb.checked) state.columns = state.columns.filter((k) => k !== key);
  // Сохраняем порядок по COLUMNS
  state.columns = COLUMNS.filter((c) => state.columns.includes(c.key)).map((c) => c.key);
  renderTable();
});

// ---------- Диаграммы: управление ----------
document.querySelectorAll('[data-chart]').forEach((cb) => {
  cb.addEventListener('change', () => {
    state.charts[cb.dataset.chart].on = cb.checked;
    renderCharts();
  });
});
$('#rangeFrom').addEventListener('change', (e) => {
  state.charts.monthly.from = e.target.value;
  renderCharts();
});
$('#rangeTo').addEventListener('change', (e) => {
  state.charts.monthly.to = e.target.value;
  renderCharts();
});

// Сворачивание раздела «Диаграммы»
const chartsToggle = $('#chartsToggle');
const chartsBody = $('#chartsBody');
chartsToggle.addEventListener('click', () => {
  const open = !chartsBody.classList.toggle('hidden');
  chartsToggle.setAttribute('aria-expanded', String(open));
  chartsToggle.classList.toggle('open', open);
});

// ---------- Экспорт / Импорт ----------
function csvCell(v) {
  return `"${String(v ?? '').replace(/"/g, '""')}"`;
}

$('#exportCsv').addEventListener('click', () => {
  if (!state.cars.length) return toast('Нет данных для экспорта');
  const header = ['Марка', 'Модель', 'Цвет/Вариант', 'Производитель', 'Цена руб',
    'MSRP', 'Дата покупки', 'Дата получения', 'Масштаб', 'Куплена в', 'Под кейсом', 'Курс USD ₽', 'Модификации'];
  const rows = state.cars.map((c) => [
    c.make, c.model, c.color, c.maker, c.price,
    c.msrp, c.date, c.received, c.scale, c.store, c.inCase, c.rate || '', c.mods,
  ]);
  const csv = [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
  download('\ufeff' + csv, 'collection.csv', 'text/csv;charset=utf-8');
  toast('CSV сохранён');
});

$('#exportJson').addEventListener('click', () => {
  if (!state.cars.length) return toast('Нет данных для экспорта');
  download(JSON.stringify(state.cars, null, 2), 'collection.json', 'application/json');
  toast('JSON сохранён');
});

$('#importFile').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      if (!Array.isArray(data)) throw new Error('not array');
      replaceCars(data);
      render();
      toast(`Импортировано: ${state.cars.length} шт`);
    } catch (err) {
      toast('Не удалось прочитать файл');
    }
  };
  reader.readAsText(file);
  e.target.value = '';
});

// ---------- Синхронизация через GitHub Gist ----------
// Токен хранится только в localStorage этого устройства (вне песочницы).
const syncMem = {};
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return syncMem[k] || null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { syncMem[k] = v; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { delete syncMem[k]; } },
};

let syncReady = false;
let pushTimer = null;

function setSyncStatus(msg) {
  $('#syncStatus').textContent = msg;
}

function syncHeaders() {
  return {
    'Authorization': 'Bearer ' + store.get('garageToken'),
    'Accept': 'application/vnd.github+json',
  };
}

async function apiCall(url, opts) {
  const resp = await fetch(url, opts);
  if (!resp.ok) {
    let msg = 'HTTP ' + resp.status;
    if (resp.status === 404) msg += ' — скорее всего у токена нет доступа к гистам: нужен Classic-токен с галочкой «gist»';
    if (resp.status === 401) msg += ' — токен недействителен или скопирован с ошибкой';
    if (resp.status === 403) msg += ' — токену запрещены нужные права';
    throw new Error(msg);
  }
  return resp.json();
}

function schedulePush() {
  if (!syncReady || !store.get('garageGistId')) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(pushGist, 1500);
}

async function pushGist() {
  const id = store.get('garageGistId');
  if (!id || !store.get('garageToken')) return setSyncStatus('Синхронизация не настроена.');
  try {
    setSyncStatus('Сохраняю в гист...');
    await apiCall('https://api.github.com/gists/' + id, {
      method: 'PATCH',
      headers: syncHeaders(),
      body: JSON.stringify({ files: { 'collection.json': { content: JSON.stringify(state.cars, null, 2) } } }),
    });
    setSyncStatus('✓ Синхронизировано: ' + new Date().toLocaleTimeString('ru-RU'));
  } catch (e) {
    setSyncStatus('Ошибка сохранения: ' + e.message);
  }
}

async function pullGist() {
  const id = store.get('garageGistId');
  if (!id || !store.get('garageToken')) return;
  try {
    setSyncStatus('Загружаю с гита...');
    const data = await apiCall('https://api.github.com/gists/' + id, { headers: syncHeaders() });
    const file = data.files['collection.json'];
    if (!file) throw new Error('файл не найден');
    const list = JSON.parse(file.content);
    if (!Array.isArray(list)) throw new Error('неверный формат');
    replaceCars(list);
    render();
    setSyncStatus('✓ Загружено ' + list.length + ' шт · ' + new Date().toLocaleTimeString('ru-RU'));
  } catch (e) {
    setSyncStatus('Ошибка загрузки: ' + e.message);
  }
}

// Ищем уже созданный ранее гист коллекции (по описанию), чтобы не создавать дубли
async function findExistingGist() {
  const list = await apiCall('https://api.github.com/gists', { headers: syncHeaders() });
  const found = list.find((g) => String(g.description || '').toLowerCase().includes('гараж коллекционера'));
  return found ? found.id : null;
}

async function connectGist() {
  const token = $('#tokenInput').value.trim() || store.get('garageToken');
  if (!token) return toast('Сначала введи токен');
  store.set('garageToken', token);
  $('#tokenInput').value = '';
  if (store.get('garageGistId')) return pullGist();
  try {
    setSyncStatus('Ищу существующий гист...');
    const id = await findExistingGist();
    if (id) {
      store.set('garageGistId', id);
      syncReady = true;
      toast('Гист найден и подключён');
      await pullGist();
    } else {
      await createGist(token);
    }
  } catch (e) {
    setSyncStatus('Ошибка подключения к гисту: ' + e.message);
  }
}

async function createGist(token) {
  if (!token) return toast('Сначала введи токен');
  try {
    setSyncStatus('Создаю гист...');
    const data = await apiCall('https://api.github.com/gists', {
      method: 'POST',
      headers: syncHeaders(),
      body: JSON.stringify({
        description: 'Коллекция машинок — гараж коллекционера',
        public: false,
        files: { 'collection.json': { content: JSON.stringify(state.cars, null, 2) } },
      }),
    });
    store.set('garageGistId', data.id);
    setSyncStatus('✓ Гист создан. Дальше — автоматически.');
    toast('Гист создан');
  } catch (e) {
    setSyncStatus('Ошибка создания гиста: ' + e.message);
  }
}

$('#syncToggle').addEventListener('click', () => {
  const open = !$('#syncBody').classList.toggle('hidden');
  $('#syncToggle').setAttribute('aria-expanded', String(open));
  $('#syncToggle').classList.toggle('open', open);
});
$('#saveTokenBtn').addEventListener('click', () => {
  const t = $('#tokenInput').value.trim();
  if (!t) return toast('Введи токен');
  store.set('garageToken', t);
  $('#tokenInput').value = '';
  toast('Токен сохранён, подключаюсь к гисту...');
  connectGist();
});
$('#syncCreateBtn').addEventListener('click', connectGist);
$('#syncPushBtn').addEventListener('click', () => {
  if (!store.get('garageGistId')) return toast('Сначала создай гист');
  pushGist();
});
$('#syncPullBtn').addEventListener('click', () => {
  if (!store.get('garageGistId')) return toast('Сначала создай гист');
  pullGist();
});
$('#syncForgetBtn').addEventListener('click', () => {
  store.del('garageToken');
  store.del('garageGistId');
  syncReady = false;
  setSyncStatus('Синхронизация не настроена.');
  toast('Токен и гист забыты на этом устройстве');
});

// Первичная загрузка: если гист подключён — тянем данные с него
if (store.get('garageGistId') && store.get('garageToken')) {
  pullGist().finally(() => { syncReady = true; });
} else {
  syncReady = true;
}

// ---------- Инициализация: загрузка коллекции из CSV ----------
$('#fDate').value = new Date().toISOString().slice(0, 10);

// Диапазон дат по умолчанию: текущая дата минус год — сегодня
const today = new Date();
const yearAgo = new Date(today.getFullYear() - 1, today.getMonth(), today.getDate());
state.charts.monthly.from = yearAgo.toISOString().slice(0, 10);
state.charts.monthly.to = today.toISOString().slice(0, 10);
$('#rangeFrom').value = state.charts.monthly.from;
$('#rangeTo').value = state.charts.monthly.to;

renderColChecks();
replaceCars(SEED_CARS);
render();