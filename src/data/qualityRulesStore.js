import { reactive, watch } from 'vue'
import { qualityRuleSeed } from './qualityRuleSeed'

const STORAGE_KEY = 'etc-quality-rules-v1'

function cloneSeed() {
  return JSON.parse(JSON.stringify(qualityRuleSeed))
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return cloneSeed()
    const parsed = JSON.parse(raw)
    if (!parsed?.levels || !parsed?.items || !parsed?.voiceRules || !parsed?.issues) {
      return cloneSeed()
    }
    return {
      levels: parsed.levels,
      items: parsed.items,
      voiceRules: parsed.voiceRules,
      issues: parsed.issues,
    }
  } catch {
    return cloneSeed()
  }
}

export const qualityRules = reactive(loadState())

watch(qualityRules, (state) => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
}, { deep: true })

function nextId(list, prefix) {
  const max = list.reduce((highest, item) => {
    const matched = String(item.id).match(/(\d+)$/)
    return Math.max(highest, matched ? Number(matched[1]) : 0)
  }, 0)
  return `${prefix}-${max + 1}`
}

export function saveVoiceDetail(form) {
  const item = qualityRules.items.find((entry) => entry.id === form.itemId)
  const score = Number(form.score)
  const cap = Number(item?.cap)
  if (!item || score > 0 || score < -cap) {
    return { error: `分值不能超过该二级指标的 -${cap}` }
  }
  const payload = { itemId: form.itemId, text: form.text.trim(), score }
  if (form.id) {
    Object.assign(qualityRules.voiceRules.find((rule) => rule.id === form.id), payload)
    return { id: form.id }
  }
  const created = { id: nextId(qualityRules.voiceRules, 'vr'), ...payload }
  qualityRules.voiceRules.push(created)
  return { id: created.id }
}

export function deleteVoiceRule(id) {
  qualityRules.voiceRules = qualityRules.voiceRules.filter((rule) => rule.id !== id)
}

export function saveIssue(form) {
  const payload = {
    domain: form.domain.trim(),
    severity: form.severity.trim(),
    text: form.text.trim(),
    result: String(form.result ?? '').trim(),
  }
  if (form.id) {
    Object.assign(qualityRules.issues.find((issue) => issue.id === form.id), payload)
    return form.id
  }
  const created = { id: nextId(qualityRules.issues, 'vi'), ...payload }
  qualityRules.issues.push(created)
  return created.id
}

export function deleteIssue(id) {
  qualityRules.issues = qualityRules.issues.filter((issue) => issue.id !== id)
}
