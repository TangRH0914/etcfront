const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api'

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  })
  const text = await response.text()
  let body = null
  if (text) {
    try {
      body = JSON.parse(text)
    } catch {
      body = text
    }
  }
  if (!response.ok) {
    const message = body && typeof body === 'object' && body.message
      ? body.message
      : `请求失败（${response.status}）`
    const error = new Error(message)
    error.status = response.status
    throw error
  }
  return { body, response }
}

export async function queryQualityInspections(params) {
  const { body, response } = await request('/quality-inspections/query', {
    method: 'POST',
    body: JSON.stringify(params),
  })
  const items = Array.isArray(body) ? body : []
  return {
    items,
    total: Number(response.headers.get('X-Total-Count') || items.length),
  }
}

export async function getQualityInspectionDetail(id) {
  const { body } = await request('/quality-inspections/detail', {
    method: 'POST',
    body: JSON.stringify({ id }),
  })
  return body
}

export async function queryScoringRules() {
  const { body } = await request('/scoring-rules/query', {
    method: 'POST',
    body: JSON.stringify({}),
  })
  return Array.isArray(body) ? body : []
}
