import { deductionModules } from './inspectionStats.js'
import { voiceScoreStandard } from './voiceScoreStandard.js'

const cleanName = (name) => name.replace(/（[^）]*）/g, '').trim()
const baseModules = deductionModules([])

// Use the same scoring catalog as the inspection detail page. The record data
// identifies second-level scoring items, not individual third-level rules.
const catalog = voiceScoreStandard.map((group) => {
  const name = cleanName(group.name)
  const module = baseModules.find((entry) => entry.name === name)
  return {
    name,
    cap: Number(group.name.match(/\d+/)?.[0] || 0),
    items: group.items.map((item) => {
      const definition = module.items.find((entry) => entry.name === cleanName(item.name))
      return {
        ...definition,
        rules: item.rules.map((rule, index) => ({
          id: `${definition.id}-detail-${index}`,
          text: rule.text,
          score: rule.score === '' ? null : Number(rule.score),
        })),
      }
    }),
  }
})

export function frequencyOrder(items) {
  return items
    .map((item, index) => ({ item, index }))
    .sort((left, right) => right.item.count - left.item.count || left.index - right.index)
    .map(({ item }) => item)
}

export function qualityScoreSummary(rows) {
  const count = rows.length
  const scores = rows.map((row) => row.systemScore).sort((left, right) => left - right)
  const averageOf = (values) => count ? values.reduce((sum, value) => sum + value, 0) / count : 0
  const risks = { normal: 0, general: 0, severe: 0 }
  rows.forEach((row) => {
    if (row.risk === '正常') risks.normal += 1
    if (row.risk === '一般问题') risks.general += 1
    if (row.risk === '严重问题') risks.severe += 1
  })

  const modules = deductionModules(rows)
  const groups = catalog.map((group) => {
    const module = modules.find((entry) => entry.name === group.name)
    const categories = rows.map((row) => row.categories.find((entry) => entry.name === group.name))
    return {
      ...group,
      count: module.count,
      average: averageOf(categories.map((entry) => entry.remain)),
      rate: averageOf(categories.map((entry) => entry.remain / entry.cap)) * 100,
      deducted: categories.reduce((sum, entry) => sum + entry.deducted, 0),
      items: group.items.map((item) => ({
        ...item,
        count: module.items.find((entry) => entry.id === item.id).count,
        deducted: rows.reduce((sum, row) => sum + (row.hits.find((hit) => hit.id === item.id)?.deducted || 0), 0),
      })),
    }
  })

  return {
    count,
    average: averageOf(scores),
    median: count ? (scores[Math.floor((count - 1) / 2)] + scores[Math.floor(count / 2)]) / 2 : null,
    min: count ? scores[0] : null,
    max: count ? scores[count - 1] : null,
    risks,
    groups,
    totalHits: groups.reduce((sum, group) => sum + group.count, 0),
    weakest: count ? [...groups].sort((left, right) => left.rate - right.rate)[0] : null,
    frequent: count ? frequencyOrder(groups)[0] : null,
    largestDeduction: count ? [...groups].sort((left, right) => right.deducted - left.deducted)[0] : null,
    topItems: groups.flatMap((group) => group.items)
      .filter((item) => item.count)
      .sort((left, right) => right.count - left.count || right.deducted - left.deducted)
      .slice(0, 2),
  }
}

export function qualityScoreDistribution(rows) {
  const buckets = [
    { label: '＜60', min: 0, max: 60 },
    { label: '60–69', min: 60, max: 70 },
    { label: '70–79', min: 70, max: 80 },
    { label: '80–89', min: 80, max: 90 },
    { label: '90–100', min: 90, max: 101 },
  ].map((bucket) => ({
    ...bucket,
    count: rows.filter((row) => row.systemScore >= bucket.min && row.systemScore < bucket.max).length,
  }))
  const peak = Math.max(1, ...buckets.map((bucket) => bucket.count))
  return buckets.map((bucket) => ({ ...bucket, height: bucket.count / peak * 64 }))
}
