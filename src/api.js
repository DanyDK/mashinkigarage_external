async function request(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });

  const result = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(result && result.error ? result.error : `HTTP ${response.status}`);
  }
  return result;
}

export function getCars() {
  return request('/api/cars');
}

export function getUsdRate(purchaseDate) {
  return request(`/api/rates/usd?date=${encodeURIComponent(purchaseDate)}`);
}

export function createCar(car) {
  return request('/api/cars', {
    method: 'POST',
    body: JSON.stringify(car),
  });
}

export function saveCar(id, car) {
  return request(`/api/cars/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(car),
  });
}

export function deleteCar(id) {
  return request(`/api/cars/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function replaceCollection(cars) {
  return request('/api/cars', {
    method: 'PUT',
    body: JSON.stringify(cars),
  });
}
