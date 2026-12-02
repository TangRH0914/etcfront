import { inspectionRecords } from './inspectionRecords'

const transcript = [
  {
    segmentId: 1,
    speaker: '坐席',
    startMillis: 2000,
    endMillis: 6500,
    text: '您好，这里是云南高速 ETC 客服，请问有什么可以帮您？',
  },
  {
    segmentId: 2,
    speaker: '客户',
    startMillis: 11000,
    endMillis: 18000,
    text: '我想咨询一下，昨天晚上在高速出口产生的扣费明细。',
  },
  {
    segmentId: 3,
    speaker: '坐席',
    startMillis: 22000,
    endMillis: 30000,
    text: '请您提供车牌号，我帮您查询对应的通行记录。',
  },
  {
    segmentId: 4,
    speaker: '客户',
    startMillis: 32000,
    endMillis: 38000,
    text: '云A·D3921。',
  },
  {
    segmentId: 5,
    speaker: '坐席',
    startMillis: 41000,
    endMillis: 53000,
    text: '已查询到对应通行记录，目前有一笔扣费正在处理中，我会继续为您核对。',
  },
  {
    segmentId: 6,
    speaker: '客户',
    startMillis: 56000,
    endMillis: 62000,
    text: '好的，那麻烦尽快帮我处理。',
  },
  {
    segmentId: 7,
    speaker: '坐席',
    startMillis: 65000,
    endMillis: 72000,
    text: '已经为您登记，后续会按流程跟进处理结果。',
  },
  {
    segmentId: 8,
    speaker: '客户',
    startMillis: 75000,
    endMillis: 78000,
    text: '好的，谢谢。',
  },
]

const workOrder = {
  id: 1,
  workOrderNo: 'MOCK-WO-001',
  businessCategory: '通行费争议',
  appealCategory: {
    yjsqid: 'mock-1',
    yjsqmc: '通行费业务',
    ejsqid: 'mock-1-1',
    ejsqmc: '扣费争议',
    sjsqid: 'mock-1-1-1',
    sjsqmc: '重复扣费',
  },
  userProblem: '用户反馈通行扣费存在疑问，希望核实扣费记录和处理状态。',
  userDemand: '核实扣费明细并确认后续处理进度',
  agentReply: '已查询对应通行记录，说明当前处理状态，并为用户登记跟进。',
  handlingSuggestion: '建议持续跟进扣费处理结果，并及时向用户反馈。',
  acceptedAt: '2026-11-01 09:30:00',
  closedAt: '2026-11-01 09:42:00',
}

const deductionRules = [
  {
    sjpfid: 'mock-ending',
    sjpfmc: '首尾语不完整',
    yjpfid: 'service',
    yjpfmc: '服务能力',
    ejpfid: 'language',
    ejpfmc: '服务用语规范',
    ruleCap: 10,
    reason: '来电人挂机，结束语未完整表达。',
  },
  {
    sjpfid: 'mock-emotion',
    sjpfmc: '不能够感知/判断客户的情绪变化',
    yjpfid: 'skill',
    yjpfmc: '技巧能力',
    ejpfid: 'communication',
    ejpfmc: '聆听沟通',
    ruleCap: 7,
    reason: '已告知处理路径，但未进一步识别客户情绪变化。',
  },
  {
    sjpfid: 'mock-process',
    sjpfmc: '业务流程执行不完整',
    yjpfid: 'business',
    yjpfmc: '业务能力',
    ejpfid: 'process',
    ejpfmc: '业务处理',
    ruleCap: 35,
    reason: '业务处理说明不够完整，需要进一步补充处理节点。',
  },
]

function buildDeductions(score) {
  const total = Math.min(100, Math.max(0, 100 - (Number(score) || 100)))
  if (!total) return []
  const amounts = total <= 8
    ? [Math.min(3, total), Math.max(0, total - 3), 0]
    : [3, 5, total - 8]
  return deductionRules
    .map((rule, index) => ({ ...rule, deducted: amounts[index] }))
    .filter((rule) => rule.deducted > 0)
}

function buildCategories(deductions) {
  return [
    { yjpfid: 'service', yjpfmc: '服务能力', cap: 35 },
    { yjpfid: 'skill', yjpfmc: '技巧能力', cap: 30 },
    { yjpfid: 'business', yjpfmc: '业务能力', cap: 35 },
  ].map((category) => {
    const deducted = deductions
      .filter((item) => item.yjpfid === category.yjpfid)
      .reduce((sum, item) => sum + item.deducted, 0)
    return {
      ...category,
      deducted,
      remaining: Math.max(0, category.cap - deducted),
    }
  })
}

export function findMockInspectionRecord(routeId) {
  const directMatch = inspectionRecords.find((item) => String(item.id) === routeId)
  if (directMatch) return directMatch
  const index = Number(routeId) - 1
  return Number.isInteger(index) && index >= 0 ? inspectionRecords[index] || null : null
}

export function buildMockInspectionDetail(record) {
  const deductions = buildDeductions(record.score)
  return {
    id: record.id,
    fileName: record.name,
    audioPath: '',
    recordedAt: record.recordedAt,
    durationSeconds: record.duration,
    score: record.score,
    riskLevelName: record.risk,
    analysisStatus: '已完成',
    workOrders: [workOrder],
    transcript,
    categories: buildCategories(deductions),
    deductions,
    manualReviewRequired: record.manualReviewRequired,
  }
}
