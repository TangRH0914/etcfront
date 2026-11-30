import { reactive, watch } from 'vue'

const STORAGE_KEY = 'etc-model-configs-v2'

function json(value) {
  return JSON.stringify(value, null, 2)
}

function createSeed() {
  return {
    asr: [
      {
        id: 'asr-1',
        name: '语音转写',
        method: 'POST',
        endpoint: 'https://asr.example.com/v1/transcribe',
        model: 'paraformer-zh',
        appId: 'asr-7f3a21',
        apiKey: '',
        timeout: 60,
        note: '',
        active: true,
        params: [{ name: 'language', value: 'zh-CN', type: 'string', description: '识别语言' }],
        headers: [{ name: 'X-Scene', value: 'etc-quality', type: 'string', description: '质检场景' }],
        bodyParams: [],
        bodyType: 'json',
        bodyText: json({
          fileName: '20260414-001.wav',
          audioUrl: '录音文件地址',
          model: 'paraformer-zh',
        }),
        responseText: json({
          text: '您好，这里是云南高速客服。我想咨询 ETC 通行费。',
          segments: [
            { role: '话务员', text: '您好，这里是云南高速客服。' },
            { role: '客户', text: '我想咨询 ETC 通行费。' },
          ],
        }),
      },
      {
        id: 'asr-2',
        name: '录音文件转写',
        method: 'POST',
        endpoint: 'https://asr.example.com/v1/file',
        model: 'sensevoice-small',
        appId: 'asr-18c904',
        apiKey: '',
        timeout: 90,
        note: '',
        active: false,
        params: [{ name: 'format', value: 'wav', type: 'string', description: '录音格式' }],
        headers: [],
        bodyParams: [],
        bodyType: 'json',
        bodyText: json({
          fileName: '20260414-018.wav',
          audioUrl: '录音文件地址',
          model: 'sensevoice-small',
        }),
        responseText: json({
          taskId: 'asr-20260414-018',
          text: '通行费是从昆明南收费站计到呈贡收费站。',
        }),
      },
      {
        id: 'asr-3',
        name: '转写进度查询',
        method: 'GET',
        endpoint: 'https://asr.example.com/v1/tasks',
        model: 'paraformer-zh',
        appId: 'asr-c51e80',
        apiKey: '',
        timeout: 30,
        note: '',
        active: false,
        params: [{ name: 'taskId', value: 'asr-20260414-018', type: 'string', description: '转写任务编号' }],
        headers: [],
        bodyParams: [],
        bodyType: 'none',
        bodyText: '',
        responseText: json({
          taskId: 'asr-20260414-018',
          status: '完成',
          text: '通行费是从昆明南收费站计到呈贡收费站。',
        }),
      },
    ],
    llm: [
      {
        id: 'llm-1',
        name: '质检评分',
        method: 'POST',
        endpoint: 'https://llm.example.com/v1/score',
        model: 'qwen-plus',
        appId: 'llm-91c04e',
        apiKey: '',
        timeout: 120,
        note: '',
        active: true,
        params: [{ name: 'scene', value: 'etc', type: 'string', description: '质检场景' }],
        headers: [{ name: 'X-Scene', value: 'etc-quality', type: 'string', description: '质检场景' }],
        bodyParams: [],
        bodyType: 'json',
        bodyText: json({
          model: 'qwen-plus',
          transcript: 'ASR 返回的转写文本',
          rules: { scoreStandard: '评分标准', riskLevel: '风险等级' },
        }),
        responseText: json({
          score: 86,
          analysis: '问候语不规范，业务解答准确。',
          deductions: [{ item: '服务态度', score: -5, reason: '未使用规范问候语' }],
          risks: [{ domain: '服务', severity: '一般问题', text: '服务用语不规范' }],
        }),
      },
      {
        id: 'llm-2',
        name: '风险分析',
        method: 'POST',
        endpoint: 'https://llm.example.com/v1/risk',
        model: 'qwen-max',
        appId: 'llm-b2e817',
        apiKey: '',
        timeout: 120,
        note: '',
        active: false,
        params: [{ name: 'scene', value: 'etc', type: 'string', description: '质检场景' }],
        headers: [],
        bodyParams: [],
        bodyType: 'json',
        bodyText: json({
          model: 'qwen-max',
          transcript: 'ASR 返回的转写文本',
          rules: { riskLevel: '风险等级' },
        }),
        responseText: json({
          risks: [
            { domain: '服务', severity: '一般问题', text: '服务用语不规范' },
            { domain: '业务', severity: '严重问题', text: '通行费解释与计费规则不符' },
          ],
        }),
      },
      {
        id: 'llm-3',
        name: '质检复核',
        method: 'POST',
        endpoint: 'https://llm.example.com/v1/review',
        model: 'glm-4',
        appId: 'llm-44d0ab',
        apiKey: '',
        timeout: 90,
        note: '',
        active: false,
        params: [{ name: 'scene', value: 'etc', type: 'string', description: '质检场景' }],
        headers: [],
        bodyParams: [],
        bodyType: 'json',
        bodyText: json({
          model: 'glm-4',
          score: 86,
          analysis: '问候语不规范，业务解答准确。',
        }),
        responseText: json({
          score: 86,
          confirmed: true,
          analysis: '复核维持原评分。',
        }),
      },
    ],
  }
}

const BODY_TYPES = ['none', 'form-data', 'urlencoded', 'json', 'xml', 'text', 'binary', 'graphql', 'msgpack']

function normalizeParams(list) {
  if (!Array.isArray(list)) return []
  return list
    .map((item) => ({
      name: String(item?.name || '').trim(),
      value: String(item?.value ?? ''),
      type: ['string', 'number', 'boolean'].includes(item?.type) ? item.type : 'string',
      description: String(item?.description || '').trim(),
      enabled: item?.enabled !== false,
    }))
    .filter((item) => item.name || item.value || item.description)
}

function normalizeEntry(entry, fallbackId) {
  return {
    id: String(entry?.id || fallbackId),
    name: String(entry?.name || ''),
    method: entry?.method === 'GET' ? 'GET' : 'POST',
    endpoint: String(entry?.endpoint || ''),
    model: String(entry?.model || ''),
    appId: String(entry?.appId || ''),
    apiKey: String(entry?.apiKey || ''),
    timeout: Number(entry?.timeout) > 0 ? Number(entry.timeout) : 60,
    note: String(entry?.note || ''),
    params: normalizeParams(entry?.params),
    headers: normalizeParams(entry?.headers),
    bodyParams: normalizeParams(entry?.bodyParams),
    bodyType: BODY_TYPES.includes(entry?.bodyType) ? entry.bodyType : 'none',
    bodyText: String(entry?.bodyText || ''),
    responseText: String(entry?.responseText || ''),
    active: Boolean(entry?.active),
  }
}

function normalizeList(list, prefix) {
  const entries = Array.isArray(list) ? list.map((entry, index) => normalizeEntry(entry, `${prefix}-${index + 1}`)) : []
  if (!entries.some((entry) => entry.active) && entries[0]) entries[0].active = true
  if (entries.filter((entry) => entry.active).length > 1) {
    let seen = false
    entries.forEach((entry) => {
      if (!entry.active) return
      if (seen) entry.active = false
      seen = true
    })
  }
  return entries
}

function fillAppId(entries, seedEntries) {
  const byId = new Map(seedEntries.map((entry) => [entry.id, entry.appId]))
  return entries.map((entry) => ({ ...entry, appId: entry.appId || byId.get(entry.id) || '' }))
}

function loadState() {
  const seed = createSeed()
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
    if (!saved || typeof saved !== 'object') return seed
    return {
      asr: fillAppId(normalizeList(saved.asr, 'asr'), seed.asr),
      llm: fillAppId(normalizeList(saved.llm, 'llm'), seed.llm),
    }
  } catch {
    return seed
  }
}

export const modelConfigs = reactive(loadState())

watch(modelConfigs, (state) => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
}, { deep: true })

function nextId(list, prefix) {
  const max = list.reduce((highest, entry) => {
    const value = Number(String(entry.id).replace(`${prefix}-`, ''))
    return Number.isFinite(value) ? Math.max(highest, value) : highest
  }, 0)
  return `${prefix}-${max + 1}`
}

export function modelReady(entry) {
  return Boolean(entry?.endpoint.trim() && entry?.model.trim())
}

export function activeModel(kind) {
  return modelConfigs[kind].find((entry) => entry.active) || null
}

export function saveModel(kind, form) {
  const list = modelConfigs[kind]
  const payload = {
    name: form.name.trim(),
    method: form.method === 'GET' ? 'GET' : 'POST',
    endpoint: form.endpoint.trim(),
    model: form.model.trim(),
    appId: String(form.appId || '').trim(),
    apiKey: form.apiKey.trim(),
    timeout: Number(form.timeout) > 0 ? Number(form.timeout) : 60,
    note: form.note.trim(),
    params: normalizeParams(form.params),
    headers: normalizeParams(form.headers),
    bodyParams: normalizeParams(form.bodyParams),
    bodyType: BODY_TYPES.includes(form.bodyType) ? form.bodyType : 'none',
    bodyText: String(form.bodyText || ''),
    responseText: String(form.responseText || ''),
  }
  if (form.id) {
    const current = list.find((entry) => entry.id === form.id)
    if (current) Object.assign(current, payload)
    return form.id
  }
  const created = {
    id: nextId(list, kind),
    ...payload,
    active: list.length === 0,
  }
  list.push(created)
  return created.id
}

export function activateModel(kind, id) {
  modelConfigs[kind].forEach((entry) => {
    entry.active = entry.id === id
  })
}

export function deleteModel(kind, id) {
  const list = modelConfigs[kind]
  const removed = list.find((entry) => entry.id === id)
  const next = list.filter((entry) => entry.id !== id)
  if (removed?.active && next[0]) next[0].active = true
  modelConfigs[kind] = next
}
