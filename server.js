import 'dotenv/config';
import express from 'express';
import pg from 'pg';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SEED_CARS } from './src/seed.js';

const { Pool } = pg;
pg.types.setTypeParser(1082, (value) => value);
const app = express();
const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || '127.0.0.1';
const root = path.dirname(fileURLToPath(import.meta.url));

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is required. Copy .env.example to .env and configure PostgreSQL.');
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const fields = [
  'make', 'model', 'color', 'maker', 'scale', 'price', 'msrp', 'purchased',
  'received', 'store', 'in_case', 'mods', 'rate',
];

app.use(express.json({ limit: '2mb' }));
app.use(express.static(root));

function toCar(row) {
  return {
    id: row.id,
    make: row.make,
    model: row.model,
    color: row.color,
    maker: row.maker,
    scale: row.scale,
    price: Number(row.price),
    msrp: row.msrp,
    purchased: row.purchased || '',
    received: row.received || '',
    store: row.store,
    inCase: row.in_case,
    mods: row.mods,
    rate: Number(row.rate),
  };
}

function isDateOnly(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function normalizeCar(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Each car must be a JSON object.');
  }

  const toNonNegativeNumber = (value, label) => {
    if (value === undefined || value === null || value === '') return 0;
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0) {
      throw new Error(`${label} must be a non-negative number.`);
    }
    return number;
  };
  const price = toNonNegativeNumber(input.price, 'Price');
  const rate = toNonNegativeNumber(input.rate, 'Exchange rate');

  const purchaseDate = input.purchased === undefined ? input.date : input.purchased;
  const purchased = purchaseDate ? String(purchaseDate) : null;
  const received = input.received ? String(input.received) : null;
  for (const value of [purchased, received]) {
    if (value && !isDateOnly(value)) {
      throw new Error('Dates must use YYYY-MM-DD format.');
    }
  }

  const id = input.id ? String(input.id) : randomUUID();
  if (id.length > 128) throw new Error('Car id is too long.');

  return {
    id,
    make: String(input.make || input.name || ''),
    model: String(input.model || ''),
    color: String(input.color || ''),
    maker: String(input.maker || input.brand || ''),
    scale: String(input.scale || '1:64'),
    price,
    msrp: String(input.msrp || ''),
    purchased,
    received,
    store: String(input.store || ''),
    in_case: String(input.inCase || 'Да'),
    mods: String(input.mods || ''),
    rate,
  };
}

function insertCar(client, car) {
  return client.query(
    `INSERT INTO cars (id, ${fields.join(', ')})
     VALUES ($1, ${fields.map((_, index) => `$${index + 2}`).join(', ')})
     RETURNING *`,
    [car.id, ...fields.map((field) => car[field])]
  );
}

app.get('/api/cars', async (req, res, next) => {
  try {
    const result = await pool.query('SELECT * FROM cars ORDER BY purchased DESC NULLS LAST, id');
    res.json(result.rows.map(toCar));
  } catch (error) {
    next(error);
  }
});

app.get('/api/rates/usd', async (req, res) => {
  const purchaseDate = typeof req.query.date === 'string' ? req.query.date : '';
  if (!isDateOnly(purchaseDate)) {
    return res.status(400).json({ error: 'Укажи корректную дату покупки.' });
  }

  try {
    const [year, month, day] = purchaseDate.split('-');
    const url = new URL('https://www.cbr.ru/scripts/XML_daily.asp');
    url.searchParams.set('date_req', `${day}/${month}/${year}`);
    const response = await fetch(url, {
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`Bank of Russia returned HTTP ${response.status}.`);

    const xml = await response.text();
    const currencies = xml.match(/<Valute\b[^>]*>[\s\S]*?<\/Valute>/g) || [];
    const usd = currencies.find((item) => /<CharCode>USD<\/CharCode>/.test(item));
    const value = usd && usd.match(/<VunitRate>([^<]+)<\/VunitRate>/);
    const date = xml.match(/<ValCurs\b[^>]*\bDate="([^"]+)"/);
    const rate = value ? Number(value[1].replace(',', '.')) : NaN;

    if (!Number.isFinite(rate) || rate <= 0) {
      throw new Error('USD rate was not found in the Bank of Russia response.');
    }

    res.json({ rate, date: date ? date[1] : null });
  } catch (error) {
    console.error('Could not fetch USD rate:', error);
    res.status(502).json({ error: 'Не удалось получить курс USD с сайта ЦБ РФ.' });
  }
});

app.post('/api/cars', async (req, res, next) => {
  try {
    const car = normalizeCar(req.body);
    const result = await insertCar(pool, car);
    res.status(201).json(toCar(result.rows[0]));
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'Car id already exists.' });
    if (!error.code) return res.status(400).json({ error: error.message });
    next(error);
  }
});

app.put('/api/cars/:id', async (req, res, next) => {
  try {
    const car = normalizeCar({ ...req.body, id: req.params.id });
    const result = await pool.query(
      `UPDATE cars SET ${fields.map((field, index) => `${field} = $${index + 1}`).join(', ')}
       WHERE id = $${fields.length + 1} RETURNING *`,
      [...fields.map((field) => car[field]), car.id]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Car not found.' });
    res.json(toCar(result.rows[0]));
  } catch (error) {
    if (!error.code) return res.status(400).json({ error: error.message });
    next(error);
  }
});

app.delete('/api/cars/:id', async (req, res, next) => {
  try {
    const result = await pool.query('DELETE FROM cars WHERE id = $1', [req.params.id]);
    if (!result.rowCount) return res.status(404).json({ error: 'Car not found.' });
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.put('/api/cars', async (req, res, next) => {
  if (!Array.isArray(req.body)) {
    return res.status(400).json({ error: 'Expected a JSON array of cars.' });
  }
  if (req.body.length > 5000) {
    return res.status(413).json({ error: 'A maximum of 5000 cars can be imported at once.' });
  }

  let cars;
  try {
    cars = req.body.map(normalizeCar);
    if (new Set(cars.map((car) => car.id)).size !== cars.length) {
      return res.status(400).json({ error: 'Car ids must be unique.' });
    }
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }

  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    await client.query('DELETE FROM cars');
    for (const car of cars) await insertCar(client, car);
    await client.query('COMMIT');
    res.json(cars.map(toCar));
  } catch (error) {
    if (client) await client.query('ROLLBACK');
    next(error);
  } finally {
    if (client) client.release();
  }
});

app.use((error, req, res, next) => {
  if (error instanceof SyntaxError && error.status === 400 && 'body' in error) {
    return res.status(400).json({ error: 'Request body must be valid JSON.' });
  }
  console.error(error);
  if (res.headersSent) return next(error);
  res.status(500).json({ error: 'Database request failed.' });
});

async function initializeDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS cars (
      id text PRIMARY KEY,
      make text NOT NULL DEFAULT '',
      model text NOT NULL DEFAULT '',
      color text NOT NULL DEFAULT '',
      maker text NOT NULL DEFAULT '',
      scale text NOT NULL DEFAULT '1:64',
      price numeric(12, 2) NOT NULL DEFAULT 0 CHECK (price >= 0),
      msrp text NOT NULL DEFAULT '',
      purchased date,
      received date,
      store text NOT NULL DEFAULT '',
      in_case text NOT NULL DEFAULT 'Да',
      mods text NOT NULL DEFAULT '',
      rate numeric(12, 6) NOT NULL DEFAULT 0 CHECK (rate >= 0)
    )
  `);
  await migratePurchaseDateColumn();

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('LOCK TABLE cars IN EXCLUSIVE MODE');
    const result = await client.query('SELECT COUNT(*)::int AS count FROM cars');
    if (result.rows[0].count === 0) {
      for (const seed of SEED_CARS) await insertCar(client, normalizeCar(seed));
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function migratePurchaseDateColumn() {
  const result = await pool.query(`
    SELECT column_name
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'cars'
      AND column_name IN ('date', 'purchased')
  `);
  const columns = new Set(result.rows.map((row) => row.column_name));

  if (columns.has('date') && !columns.has('purchased')) {
    await pool.query('ALTER TABLE cars RENAME COLUMN date TO purchased');
  } else if (!columns.has('purchased')) {
    await pool.query('ALTER TABLE cars ADD COLUMN purchased date');
  } else if (columns.has('date')) {
    await pool.query('UPDATE cars SET purchased = COALESCE(purchased, date)');
  }
}

try {
  await initializeDatabase();
  app.listen(port, host, () => {
    console.log(`Garage app listening at http://${host}:${port}`);
  });
} catch (error) {
  console.error('Could not initialize PostgreSQL:', error);
  await pool.end();
  process.exitCode = 1;
}
