// Модель данных и статистика (состояние в памяти)

// Курс USD/RUB по умолчанию (актуализируй вручную при необходимости)
export const DEFAULT_RATE = 82.79;

// Все доступные столбцы реестра
export const COLUMNS = [
  { key: 'make', label: 'Марка / модель' },
  { key: 'color', label: 'Цвет / вариант' },
  { key: 'maker', label: 'Производитель' },
  { key: 'scale', label: 'Масштаб' },
  { key: 'price', label: 'Цена (уплачено)' },
  { key: 'msrp', label: 'MSRP' },
  { key: 'purchased', label: 'Дата покупки' },
  { key: 'received', label: 'Дата получения' },
  { key: 'store', label: 'Куплена в' },
  { key: 'case', label: 'Под кейсом' },
  { key: 'days', label: 'Дней владения' },
  { key: 'rate', label: 'Курс на дату покупки' },
  { key: 'mods', label: 'Модификации' },
];

export const DEFAULT_COLUMNS = ['make', 'maker', 'scale', 'price', 'msrp', 'purchased'];

export const state = {
  cars: [],
  filters: { search: '', scale: 'all', maker: 'all', sort: 'purchased-desc' },
  editingId: null,
  // Видимые столбцы реестра
  columns: [...DEFAULT_COLUMNS],
  // Настройки диаграмм
  charts: {
    monthly: { on: true, from: '', to: '' },
    scaleCount: { on: true },
    scaleSum: { on: true },
    store: { on: true },
    maker: { on: true },
    makerCount: { on: true },
    storeCount: { on: true },
  },
};

// Дней владения с даты получения (или null, если даты нет)
export function daysOwned(c) {
  if (!c.received) return null;
  return Math.max(0, Math.floor((Date.now() - new Date(c.received).getTime()) / 86400000));
}

// Ряд «траты по месяцам» в диапазоне [from, to] (включительно, строкой YYYY-MM-DD)
export function monthSeries(from, to) {
  const fromD = from ? new Date(from) : null;
  const toD = to ? new Date(to) : null;
  let start = fromD || new Date(2000, 0, 1);
  if (toD && toD < start) return [];
  const end = toD || new Date();
  const list = [];
  let d = new Date(start.getFullYear(), start.getMonth(), 1);
  while (d <= end) {
    const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    const sum = state.cars
      .filter((c) => String(c.purchased || '').slice(0, 7) === key)
      .reduce((s, c) => s + (Number(c.price) || 0), 0);
    list.push({
      key,
      label: String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getFullYear()).slice(2),
      sum,
    });
    d = new Date(d.getFullYear(), d.getMonth() + 1, 1);
  }
  // Ограничиваем, чтобы график не разрастался бесконечно
  return list.slice(-24);
}

let nextId = 1;
const genId = () => {
  let id;
  do {
    id = 'c' + nextId++;
  } while (state.cars.some((c) => c.id === id));
  return id;
};

export function fullName(c) {
  return [c.make, c.model].filter(Boolean).join(' ').trim();
}

export function addCar(data) {
  state.cars.push({
    id: genId(),
    make: '',
    model: '',
    color: '',
    maker: '',
    scale: '1:64',
    price: 0,
    msrp: '',
    purchased: '',
    received: '',
    store: '',
    inCase: 'Да',
    mods: '',
    rate: 0,
    ...data,
  });
}

export function updateCar(id, data) {
  const c = state.cars.find((x) => x.id === id);
  if (c) Object.assign(c, data);
}

export function removeCar(id) {
  const i = state.cars.findIndex((x) => x.id === id);
  if (i >= 0) state.cars.splice(i, 1);
}

export function getCar(id) {
  return state.cars.find((x) => x.id === id);
}

export function replaceCars(list) {
  const ids = new Set();
  state.cars = list.map((c) => {
    let id = c.id ? String(c.id) : '';
    if (!id || ids.has(id)) {
      do {
        id = genId();
      } while (ids.has(id));
    }
    ids.add(id);
    return {
      id,
      make: c.make || c.name || '',
      model: c.model || '',
      color: c.color || '',
      maker: c.maker || c.brand || '',
      scale: c.scale || '1:64',
      price: Number(c.price) || 0,
      msrp: c.msrp || '',
      purchased: c.purchased || c.date || '',
      received: c.received || '',
      store: c.store || '',
      inCase: c.inCase || 'Да',
      mods: c.mods || '',
      rate: Number(c.rate) || 0,
    };
  });
}

export function uniqueMakers() {
  return [...new Set(state.cars.map((c) => c.maker).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b)
  );
}

const sorters = {
  'purchased-desc': (a, b) => String(b.purchased || '').localeCompare(String(a.purchased || '')),
  'purchased-asc': (a, b) => String(a.purchased || '').localeCompare(String(b.purchased || '')),
  'price-desc': (a, b) => (Number(b.price) || 0) - (Number(a.price) || 0),
  'price-asc': (a, b) => (Number(a.price) || 0) - (Number(b.price) || 0),
  'name-asc': (a, b) => fullName(a).localeCompare(fullName(b)),
};

export function filteredCars() {
  const { search, scale, maker, sort } = state.filters;
  const q = search.trim().toLowerCase();

  let list = state.cars.filter((c) => {
    if (scale !== 'all' && c.scale !== scale) return false;
    if (maker !== 'all' && c.maker !== maker) return false;
    if (q) {
      const hay = `${c.make} ${c.model} ${c.color} ${c.maker} ${c.store} ${c.mods}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return [...list].sort(sorters[sort] || sorters['purchased-desc']);
}

const moneyFmt = new Intl.NumberFormat('ru-RU', {
  style: 'currency',
  currency: 'RUB',
  maximumFractionDigits: 0,
});
export function formatMoney(n) {
  return moneyFmt.format(Number(n) || 0);
}

// Достаём число из строки вида "$60", "10$", "110 $"
export function parseMsrp(s) {
  if (!s) return 0;
  const m = String(s).match(/\d+/);
  return m ? Number(m[0]) : 0;
}

// Курс USD/RUB для машинки: зафиксированный на дату покупки, иначе текущий
export function carRate(c) {
  return Number(c.rate) > 0 ? Number(c.rate) : DEFAULT_RATE;
}

// MSRP в рублях по курсу на момент покупки
export function msrpRub(c) {
  return Math.round(parseMsrp(c.msrp) * carRate(c));
}

export function computeStats() {
  const cars = state.cars;
  const total = cars.length;
  const totalSpent = cars.reduce((s, c) => s + (Number(c.price) || 0), 0);
  const avg = total ? totalSpent / total : 0;
  const msrpTotal = cars.reduce((s, c) => s + parseMsrp(c.msrp), 0);
  const msrpTotalRub = Math.round(cars.reduce((s, c) => s + parseMsrp(c.msrp) * carRate(c), 0));

  // Сравнение оплаты с MSRP (только машинки, где MSRP известен)
  const withMsrp = cars.filter((c) => parseMsrp(c.msrp) > 0);
  const paidSum = withMsrp.reduce((s, c) => s + (Number(c.price) || 0), 0);
  const msrpRubSum = withMsrp.reduce((s, c) => s + parseMsrp(c.msrp) * carRate(c), 0);
  const vsMsrp = {
    count: withMsrp.length,
    paidSum,
    msrpRubSum: Math.round(msrpRubSum),
    diff: Math.round(paidSum - msrpRubSum),
  };

  const now = new Date();
  const thisMonth = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
  const spentThisMonth = cars
    .filter((c) => String(c.purchased || '').slice(0, 7) === thisMonth)
    .reduce((s, c) => s + (Number(c.price) || 0), 0);

  const cutoff = Date.now() - 30 * 24 * 3600 * 1000;
  const spentLast30 = cars
    .filter((c) => c.purchased && new Date(c.purchased).getTime() >= cutoff)
    .reduce((s, c) => s + (Number(c.price) || 0), 0);

  const byScale = {};
  const byMaker = {};
  for (const c of cars) {
    const ks = c.scale || '—';
    if (!byScale[ks]) byScale[ks] = { count: 0, sum: 0 };
    byScale[ks].count++;
    byScale[ks].sum += Number(c.price) || 0;

    const km = c.maker || '—';
    if (!byMaker[km]) byMaker[km] = { count: 0, sum: 0 };
    byMaker[km].count++;
    byMaker[km].sum += Number(c.price) || 0;
  }

  const byStore = {};
  for (const c of cars) {
    const ks = c.store || '—';
    if (!byStore[ks]) byStore[ks] = { count: 0, sum: 0 };
    byStore[ks].count++;
    byStore[ks].sum += Number(c.price) || 0;
  }

  let mostExpensive = null;
  for (const c of cars) {
    if (!mostExpensive || (Number(c.price) || 0) > (Number(mostExpensive.price) || 0)) {
      mostExpensive = c;
    }
  }

  const inCaseCount = cars.filter((c) => c.inCase === 'Да').length;

  // Самая старая по дате покупки; самую новую ищем среди уже полученных
  let oldest = null, newest = null;
  for (const c of cars) {
    if (!c.purchased) continue;
    if (!oldest || c.purchased < oldest.purchased) oldest = c;
    if (c.received && (!newest || c.purchased > newest.purchased)) newest = c;
  }

  return {
    total, totalSpent, avg, msrpTotal, msrpTotalRub, vsMsrp,
    spentThisMonth, spentLast30,
    byScale, byMaker, byStore, mostExpensive, inCaseCount,
    oldest: oldest ? { car: oldest, days: daysOwned(oldest) } : null,
    newest: newest ? { car: newest, days: daysOwned(newest) } : null,
  };
}