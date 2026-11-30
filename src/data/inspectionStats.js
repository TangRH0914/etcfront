import { inspectionRecords } from './inspectionRecords.js'

const scoreItems = [
  { id: 'attitude', name: '服务态度', typeName: '服务能力', cap: 15, groupCap: 35 },
  { id: 'wording', name: '服务用语规范', typeName: '服务能力', cap: 10, groupCap: 35 },
  { id: 'tone', name: '语音语调语速', typeName: '服务能力', cap: 5, groupCap: 35 },
  { id: 'expression', name: '恰当表述', typeName: '服务能力', cap: 5, groupCap: 35 },
  { id: 'listen', name: '聆听沟通', typeName: '技巧能力', cap: 7, groupCap: 30 },
  { id: 'understand', name: '正确理解', typeName: '技巧能力', cap: 8, groupCap: 30 },
  { id: 'question', name: '提问技巧', typeName: '技巧能力', cap: 5, groupCap: 30 },
  { id: 'solve', name: '解决问题', typeName: '技巧能力', cap: 10, groupCap: 30 },
  { id: 'knowledge', name: '业务知识解答准确', typeName: '业务能力', cap: 10, groupCap: 35 },
  { id: 'ticket', name: '工单填写准确', typeName: '业务能力', cap: 20, groupCap: 35 },
  { id: 'summary', name: '小结点选', typeName: '业务能力', cap: 5, groupCap: 35 },
]

const groupNames = ['服务能力', '技巧能力', '业务能力']

function hashText(value) {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function distributeHits(id, total) {
  if (total <= 0) return []
  const seed = hashText(id)
  const start = seed % scoreItems.length
  const order = scoreItems.map((_, index) => scoreItems[(start + index) % scoreItems.length])
  const hits = []
  let remain = total

  order.forEach((item, index) => {
    if (remain <= 0) return
    const skip = index < order.length - 3 && ((seed >> (index % 24)) & 1) === 0
    if (skip) return
    const bite = 1 + (hashText(`${id}:${item.id}`) % item.cap)
    const take = Math.min(item.cap, remain, bite)
    if (take <= 0) return
    hits.push({ id: item.id, name: item.name, typeName: item.typeName, cap: item.cap, deducted: take })
    remain -= take
  })

  for (const item of order) {
    if (remain <= 0) break
    const existing = hits.find((hit) => hit.id === item.id)
    const used = existing ? existing.deducted : 0
    const room = item.cap - used
    if (room <= 0) continue
    const take = Math.min(room, remain)
    if (existing) existing.deducted += take
    else hits.push({ id: item.id, name: item.name, typeName: item.typeName, cap: item.cap, deducted: take })
    remain -= take
  }

  return hits
}

export function buildProfile(record) {
  const systemScore = record.score
  const hits = distributeHits(record.id, Math.max(0, 100 - systemScore))
  const reviewed = hashText(record.id) % 5 < 3
  const manualScore = reviewed
    ? clamp(systemScore + (hashText(`${record.id}:review`) % 7) - 3, 0, 100)
    : null
  const combinedScore = reviewed ? Math.round((systemScore + manualScore) / 2) : systemScore
  const categories = groupNames.map((name) => {
    const cap = scoreItems.find((item) => item.typeName === name).groupCap
    const deducted = hits
      .filter((hit) => hit.typeName === name)
      .reduce((sum, hit) => sum + hit.deducted, 0)
    return { name, cap, deducted, remain: cap - deducted }
  })
  return {
    id: record.id,
    name: record.name,
    recordedAt: record.recordedAt,
    duration: record.duration,
    risk: record.risk,
    systemScore,
    manualScore,
    combinedScore,
    reviewed,
    hits,
    categories,
  }
}

export const inspectionProfiles = inspectionRecords.map(buildProfile)

const profileDates = inspectionProfiles.map((item) => item.recordedAt.slice(0, 10)).sort()

export const defaultStatRange = [profileDates[0], profileDates[profileDates.length - 1]]

export function profilesInRange(range) {
  const [start, end] = range || []
  return inspectionProfiles.filter((item) => {
    const date = item.recordedAt.slice(0, 10)
    if (start && date < start) return false
    if (end && date > end) return false
    return true
  })
}

function tallyRisk(current, row) {
  current.total += 1
  if (row.risk === '一般问题') current.general += 1
  if (row.risk === '严重问题') current.severe += 1
}

export function dailyRiskCounts(rows) {
  const groups = new Map()
  rows.forEach((row) => {
    const date = row.recordedAt.slice(0, 10)
    const current = groups.get(date) || { date, axisLabel: date.slice(5), total: 0, general: 0, severe: 0 }
    tallyRisk(current, row)
    groups.set(date, current)
  })
  return [...groups.values()].sort((left, right) => left.date.localeCompare(right.date))
}

export function hourlyRiskCounts(rows, day) {
  const groups = Array.from({ length: 24 }, (_, hour) => ({
    date: `${day} ${String(hour).padStart(2, '0')}:00`,
    axisLabel: `${hour}时`,
    hour,
    total: 0,
    general: 0,
    severe: 0,
  }))
  rows.forEach((row) => {
    const hour = Number(row.recordedAt.slice(11, 13))
    if (hour >= 0 && hour < 24) tallyRisk(groups[hour], row)
  })
  return groups
}

const moduleColors = {
  服务能力: { ring: '#2f7cf6', items: ['#163e86', '#2f7cf6', '#79b4f7', '#c5ddfc'] },
  技巧能力: { ring: '#1d8d73', items: ['#0c5644', '#1d8d73', '#6ec4ad', '#c5ebe1'] },
  业务能力: { ring: '#d48806', items: ['#8a5603', '#d48806', '#e8b14d', '#f8e0b0'] },
}

export function deductionModules(rows) {
  const totals = new Map()
  rows.forEach((row) => {
    row.hits.forEach((hit) => {
      totals.set(hit.id, (totals.get(hit.id) || 0) + 1)
    })
  })
  return groupNames.map((name) => {
    const palette = moduleColors[name]
    const items = scoreItems
      .filter((item) => item.typeName === name)
      .map((item, index) => ({
        id: item.id,
        name: item.name,
        count: totals.get(item.id) || 0,
        color: palette.items[index],
      }))
    return {
      name,
      color: palette.ring,
      count: items.reduce((sum, item) => sum + item.count, 0),
      items,
    }
  })
}
