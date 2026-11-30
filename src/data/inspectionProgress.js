import { inspectionRecords } from './inspectionRecords'

const QUEUED = 6
const ASR = 3
const SCORING = 2
const ASR_PROGRESS = [32, 58, 76]
const SCORE_PROGRESS = [41, 69]

export const progressStages = [
  { id: 'queued', label: '待处理' },
  { id: 'asr', label: 'ASR 识别' },
  { id: 'scoring', label: '模型评分' },
  { id: 'done', label: '已完成' },
  { id: 'failed', label: '处理失败' },
]

function stageOf(offset) {
  if (offset < QUEUED) return { stage: 'queued', progress: 0, status: 'queued' }
  if (offset < QUEUED + ASR) return { stage: 'asr', progress: ASR_PROGRESS[offset - QUEUED], status: 'running' }
  if (offset < QUEUED + ASR + SCORING) return { stage: 'scoring', progress: SCORE_PROGRESS[offset - QUEUED - ASR], status: 'running' }
  return { stage: 'failed', progress: 54, status: 'failed' }
}

export function inspectionJobs() {
  const ordered = [...inspectionRecords].sort((left, right) => left.recordedAt.localeCompare(right.recordedAt) || left.id.localeCompare(right.id))
  const finishedUntil = Math.max(0, ordered.length - (QUEUED + ASR + SCORING + 1))
  return ordered.map((record, index) => {
    const state = index < finishedUntil
      ? { stage: 'done', progress: 100, status: 'done' }
      : stageOf(index - finishedUntil)
    const stage = progressStages.find((item) => item.id === state.stage)
    return {
      id: record.id,
      name: record.name,
      recordedAt: record.recordedAt,
      stage: state.stage,
      stageLabel: stage?.label || '',
      progress: state.progress,
      status: state.status,
    }
  })
}
