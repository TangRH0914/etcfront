<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  deleteIssue,
  deleteVoiceRule,
  qualityRules,
  saveIssue,
  saveVoiceDetail,
} from '@/data/qualityRulesStore'

const domainOrder = ['服务', '业务']
const severityOrder = ['一般问题', '严重问题']

const kind = ref('voice')
const editor = ref('rule')
const draft = reactive(emptyQuery())
const query = ref(emptyQuery())
const dialogOpen = ref(false)
const form = reactive(emptyForm())

const voiceTree = computed(() => {
  const keyword = query.value.keyword.trim().toLowerCase()
  return qualityRules.levels
    .filter((level) => !query.value.level || level.name === query.value.level)
    .map((level) => {
      const items = qualityRules.items
        .filter((item) => item.levelId === level.id)
        .filter((item) => !query.value.item || item.name === query.value.item)
        .map((item) => {
          const rules = qualityRules.voiceRules.filter((rule) => rule.itemId === item.id)
          if (!keyword) return { ...item, rules }
          const own = `${level.name}${item.name}${item.explanation}`.toLowerCase().includes(keyword)
          if (own) return { ...item, rules }
          return { ...item, rules: rules.filter((rule) => rule.text.toLowerCase().includes(keyword)) }
        })
        .filter((item) => {
          if (!keyword) return true
          return item.rules.length > 0 || `${item.name}${item.explanation}`.toLowerCase().includes(keyword)
        })
      return { ...level, items }
    })
    .filter((level) => {
      if (!query.value.item && !keyword) return true
      if (keyword && level.name.toLowerCase().includes(keyword) && !query.value.item) return true
      return level.items.length > 0
    })
})

const riskBoard = computed(() => {
  const keyword = query.value.keyword.trim().toLowerCase()
  const rows = qualityRules.issues.filter((issue) => {
    if (query.value.domain && issue.domain !== query.value.domain) return false
    if (query.value.severity && issue.severity !== query.value.severity) return false
    if (keyword && !`${issue.domain}${issue.severity}${issue.text}${issue.result}`.toLowerCase().includes(keyword)) return false
    return true
  })
  return groupIssues(rows)
})

const itemFilterOptions = computed(() => {
  const level = qualityRules.levels.find((entry) => entry.name === draft.level)
  const items = level
    ? qualityRules.items.filter((entry) => entry.levelId === level.id)
    : qualityRules.items
  return [...new Set(items.map((entry) => entry.name))]
})

const panelTitle = computed(() => {
  if (kind.value === 'issue') return '智能质检风险等级'
  return '智能质检评分标准'
})

const dialogTitle = computed(() => {
  const editing = Boolean(form.id)
  if (editor.value === 'rule') return editing ? '编辑评分细则' : '新增评分细则'
  return editing ? '编辑风险标注' : '新增风险标注'
})

const dialogHint = computed(() => {
  if (editor.value === 'rule') return `评分细则属于「${form.levelName} / ${form.itemName}」，分值不能超过 -${form.itemCap}。`
  return '风险等级按服务、业务分开标注，不计入语音评分标准。'
})

function emptyQuery() {
  return { level: '', item: '', domain: '', severity: '', keyword: '' }
}

function emptyForm() {
  return {
    id: '',
    levelName: '',
    itemId: '',
    itemName: '',
    itemCap: null,
    text: '',
    score: null,
    domain: '',
    severity: '',
    result: '',
  }
}

function orderIndex(order, name) {
  const index = order.indexOf(name)
  return index === -1 ? order.length : index
}

function groupIssues(rows) {
  const domains = new Map()
  rows.forEach((issue) => {
    if (!domains.has(issue.domain)) domains.set(issue.domain, new Map())
    const severities = domains.get(issue.domain)
    if (!severities.has(issue.severity)) {
      severities.set(issue.severity, { severity: issue.severity, items: [] })
    }
    severities.get(issue.severity).items.push(issue)
  })
  return [...domains.keys()]
    .sort((left, right) => orderIndex(domainOrder, left) - orderIndex(domainOrder, right))
    .map((name) => ({
      name,
      groups: [...domains.get(name).values()]
        .sort((left, right) => orderIndex(severityOrder, left.severity) - orderIndex(severityOrder, right.severity))
        .map((group) => ({
          ...group,
          result: group.items.every((item) => item.result === group.items[0].result) ? group.items[0].result : '',
        })),
    }))
}

function levelTone(name) {
  if (name === '技巧能力') return 'is-skill'
  if (name === '业务能力') return 'is-business'
  return 'is-service'
}

function applySearch() {
  query.value = { ...draft }
}

function resetSearch() {
  Object.assign(draft, emptyQuery())
  query.value = emptyQuery()
}

function switchKind() {
  resetSearch()
}

function openDialog(nextEditor, patch = {}) {
  editor.value = nextEditor
  Object.assign(form, emptyForm(), patch)
  dialogOpen.value = true
}

function openCreate() {
  openDialog('issue')
}

function filled(value) {
  return String(value ?? '').trim().length > 0
}

function numbered(value) {
  return value !== null && value !== undefined && value !== '' && !Number.isNaN(Number(value))
}

function scoreWithinItem(score) {
  const cap = Number(form.itemCap)
  const value = Number(score)
  return value <= 0 && value >= -cap
}

function saveRule() {
  if (editor.value === 'rule') {
    if (!filled(form.text) || !numbered(form.score)) {
      ElMessage.warning('请填写评分细则和分值')
      return
    }
    if (!scoreWithinItem(form.score)) {
      ElMessage.warning(`分值不能超过该二级指标的 -${form.itemCap}`)
      return
    }
    const result = saveVoiceDetail(form)
    if (result.error) {
      ElMessage.warning(result.error)
      return
    }
  } else if (editor.value === 'issue') {
    if (!filled(form.domain) || !filled(form.severity) || !filled(form.text)) {
      ElMessage.warning('请完整填写领域、风险等级和判定说明')
      return
    }
    saveIssue(form)
  }
  dialogOpen.value = false
  ElMessage.success('已保存')
}

async function confirmRemove(message, title) {
  try {
    await ElMessageBox.confirm(message, title, {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消',
    })
    return true
  } catch {
    return false
  }
}

async function removeDetail(rule) {
  if (!await confirmRemove('删除后不可恢复。', '删除这条评分细则？')) return
  deleteVoiceRule(rule.id)
  ElMessage.success('已删除')
}

async function removeIssue(issue) {
  if (!await confirmRemove('删除后不可恢复。', '删除这条风险标注？')) return
  deleteIssue(issue.id)
  ElMessage.success('已删除')
}

watch(() => draft.level, () => {
  if (draft.item && !itemFilterOptions.value.includes(draft.item)) draft.item = ''
})
</script>

<template>
  <section class="rules-page">
    <div class="rules-filter">
      <el-form :inline="true" class="rules-form" @submit.prevent="applySearch">
        <el-form-item label="规则类型">
          <el-radio-group v-model="kind" @change="switchKind">
            <el-radio-button value="voice">评分标准</el-radio-button>
            <el-radio-button value="issue">风险等级</el-radio-button>
          </el-radio-group>
        </el-form-item>

        <template v-if="kind === 'voice'">
          <el-form-item label="一级指标">
            <el-select v-model="draft.level" placeholder="全部" clearable>
              <el-option v-for="level in qualityRules.levels" :key="level.id" :label="level.name" :value="level.name" />
            </el-select>
          </el-form-item>
          <el-form-item label="二级指标">
            <el-select v-model="draft.item" placeholder="全部" clearable>
              <el-option v-for="name in itemFilterOptions" :key="name" :label="name" :value="name" />
            </el-select>
          </el-form-item>
        </template>

        <template v-else-if="kind === 'issue'">
          <el-form-item label="领域">
            <el-select v-model="draft.domain" placeholder="全部" clearable>
              <el-option v-for="name in domainOrder" :key="name" :label="name" :value="name" />
            </el-select>
          </el-form-item>
          <el-form-item label="风险等级">
            <el-select v-model="draft.severity" placeholder="全部" clearable>
              <el-option v-for="name in severityOrder" :key="name" :label="name" :value="name" />
            </el-select>
          </el-form-item>
        </template>

        <el-form-item :label="kind === 'voice' ? '评分细则' : '判定细则'">
          <el-input v-model="draft.keyword" class="keyword-input" placeholder="搜索细则" clearable>
            <template #prefix>
              <svg class="keyword-search" viewBox="0 0 16 16" aria-hidden="true">
                <circle cx="7" cy="7" r="4.25" fill="none" stroke="currentColor" stroke-width="1.5" />
                <path d="M10.2 10.2 13.5 13.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
              </svg>
            </template>
          </el-input>
        </el-form-item>
        <el-form-item>
          <el-button class="rules-query" native-type="submit">查询</el-button>
          <el-button class="rules-reset" native-type="button" @click="resetSearch">重置</el-button>
        </el-form-item>
      </el-form>
    </div>

    <div class="rules-panel">
      <div class="rules-panel-head">
        <h2>{{ panelTitle }}</h2>
        <div v-if="kind === 'issue'" class="rules-head-actions">
          <el-button class="rules-create" @click="openCreate">新增</el-button>
        </div>
      </div>

      <div v-if="kind === 'voice'" class="rules-scroll">
        <div v-if="voiceTree.length" class="score-tree">
          <article v-for="level in voiceTree" :key="level.id" class="level-card" :class="levelTone(level.name)">
            <header class="node-head">
              <span class="node-mark">一级</span>
              <h3>{{ level.name }}</h3>
              <span class="cap-tag">-{{ level.cap }}</span>
            </header>
            <div class="item-branch">
              <section v-for="item in level.items" :key="item.id" class="item-card">
                <header class="node-head">
                  <span class="node-mark is-second">二级</span>
                  <h4>{{ item.name }}</h4>
                  <span class="cap-tag">-{{ item.cap }}</span>
                  <div class="node-actions">
                    <el-button class="rules-add" @click="openDialog('rule', { itemId: item.id, levelName: level.name, itemName: item.name, itemCap: item.cap })">新增评分细则</el-button>
                  </div>
                </header>
                <p v-if="item.explanation" class="item-explain">{{ item.explanation }}</p>
                <div class="detail-branch">
                  <article v-for="rule in item.rules" :key="rule.id" class="detail-card">
                    <p>{{ rule.text }}</p>
                    <div class="detail-side">
                      <span class="rules-score">{{ rule.score }}</span>
                      <el-button class="rules-edit" size="small" @click="openDialog('rule', { id: rule.id, itemId: item.id, levelName: level.name, itemName: item.name, itemCap: item.cap, text: rule.text, score: rule.score })">编辑</el-button>
                      <el-button class="rules-delete" size="small" @click="removeDetail(rule)">删除</el-button>
                    </div>
                  </article>
                  <p v-if="!item.rules.length" class="branch-empty">这一级下面还没有评分细则</p>
                </div>
              </section>
              <p v-if="!level.items.length" class="branch-empty">这一级下面还没有二级指标</p>
            </div>
          </article>
        </div>
        <p v-else class="branch-empty is-page">暂无匹配的评分标准</p>
      </div>

      <div v-else-if="kind === 'issue'" class="rules-scroll">
        <div v-if="riskBoard.length" class="risk-board">
          <article v-for="domain in riskBoard" :key="domain.name" class="risk-domain">
            <header class="risk-domain-head">
              <h3>{{ domain.name }}</h3>
            </header>
            <section v-for="group in domain.groups" :key="group.severity" class="risk-group">
              <header class="risk-group-head">
                <span class="rules-severity" :class="group.severity">{{ group.severity }}</span>
                <div class="node-actions">
                  <el-button class="rules-add" @click="openDialog('issue', { domain: domain.name, severity: group.severity, result: group.result })">新增</el-button>
                </div>
              </header>
              <div class="risk-list">
                <article v-for="issue in group.items" :key="issue.id" class="detail-card">
                  <div class="risk-copy">
                    <p>{{ issue.text }}</p>
                    <p v-if="!group.result" class="risk-result">{{ issue.result }}</p>
                  </div>
                  <div class="detail-side">
                    <el-button class="rules-edit" size="small" @click="openDialog('issue', issue)">编辑</el-button>
                    <el-button class="rules-delete" size="small" @click="removeIssue(issue)">删除</el-button>
                  </div>
                </article>
              </div>
            </section>
          </article>
        </div>
        <p v-else class="branch-empty is-page">暂无匹配的风险标注</p>
      </div>
    </div>

    <el-dialog v-model="dialogOpen" :title="dialogTitle" width="640px" align-center>
      <p class="rules-hint">{{ dialogHint }}</p>
      <el-form label-width="108px" class="rules-dialog-form" @submit.prevent="saveRule">
        <template v-if="editor === 'rule'">
          <el-form-item label="所属指标">
            <span class="rules-parent">{{ form.levelName }} / {{ form.itemName }}</span>
          </el-form-item>
          <el-form-item label="评分细则" required>
            <el-input v-model="form.text" type="textarea" :rows="4" placeholder="具体评分情形" />
          </el-form-item>
          <el-form-item label="分值" required>
            <el-input-number v-model="form.score" :step="1" controls-position="right" />
          </el-form-item>
        </template>

        <template v-else-if="editor === 'issue'">
          <el-form-item label="领域" required>
            <el-select v-model="form.domain" filterable allow-create default-first-option placeholder="选择或输入">
              <el-option v-for="name in domainOrder" :key="name" :label="name" :value="name" />
            </el-select>
          </el-form-item>
          <el-form-item label="风险等级" required>
            <el-select v-model="form.severity" filterable allow-create default-first-option placeholder="选择或输入">
              <el-option v-for="name in severityOrder" :key="name" :label="name" :value="name" />
            </el-select>
          </el-form-item>
          <el-form-item label="判定说明" required>
            <el-input v-model="form.text" type="textarea" :rows="4" placeholder="具体情形" />
          </el-form-item>
        </template>
      </el-form>
      <template #footer>
        <el-button class="rules-reset" @click="dialogOpen = false">取消</el-button>
        <el-button class="rules-query" @click="saveRule">保存</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<style scoped>
.rules-page {
  width: 100%;
  height: calc(100vh - 136px);
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
  margin-bottom: -16px;
}

.rules-filter {
  flex: none;
  padding: 14px 16px;
  overflow-x: auto;
  border-radius: 8px;
  background: #fff;
  box-shadow: 0 1px 2px rgba(31, 45, 61, 0.04);
}

.rules-form {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  width: max-content;
  min-width: 100%;
  margin: 0;
  white-space: nowrap;
}

.rules-form :deep(.el-form-item) {
  flex: none;
  margin-right: 12px;
  margin-bottom: 0;
}

.rules-form :deep(.el-form-item__content) {
  flex: none;
}

.rules-form :deep(.el-form-item:last-child) {
  margin-right: 0;
  margin-left: auto;
}

.rules-form :deep(.el-form-item__label) {
  padding-right: 8px;
}

.rules-form :deep(.el-select) {
  width: 128px;
}

.rules-form :deep(.keyword-input) {
  width: 168px;
}

.keyword-search {
  width: 14px;
  height: 14px;
  color: #a8abb2;
}

.rules-form :deep(.el-radio-button__inner) {
  padding: 8px 12px;
}

.rules-panel {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  border: 1px solid #e5e7eb;
  border-radius: 8px 8px 0 0;
  background: #fff;
  box-shadow: 0 1px 2px rgba(31, 45, 61, 0.04);
}

.rules-panel-head {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 16px 12px;
}

.rules-panel-head h2 {
  margin: 0;
  color: #1f2937;
  font-size: 22px;
  font-weight: 700;
}

.rules-head-actions,
.node-actions,
.detail-side {
  display: flex;
  align-items: center;
  gap: 8px;
}

.node-actions :deep(.el-button + .el-button),
.detail-side :deep(.el-button + .el-button),
.risk-group-head :deep(.el-button) {
  margin-left: 0;
}

.cap-tag {
  padding: 4px 10px;
  border: 1px solid #b9d6fb;
  border-radius: 4px;
  background: #eef5ff;
  color: #2f7cf6;
  font-size: 13px;
  font-weight: 700;
  line-height: 20px;
}

.rules-query,
.rules-create {
  height: 32px;
  padding: 0 18px;
  color: #fff;
  background: #6eb0f5;
  border: 1px solid #6eb0f5;
  border-radius: 4px;
}

.rules-query:hover,
.rules-query:focus,
.rules-create:hover,
.rules-create:focus {
  color: #fff;
  background: #8bc2f8;
  border-color: #8bc2f8;
}

.rules-reset {
  height: 32px;
  margin-left: 8px;
  padding: 0 18px;
  color: #606266;
  background: #fff;
  border: 1px solid #dcdfe6;
  border-radius: 4px;
}

.rules-reset:hover,
.rules-reset:focus {
  color: #409eff;
  background: #fff;
  border-color: #c6e2ff;
}

.rules-scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 0 16px 16px;
}

.score-tree {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.level-card,
.risk-domain {
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  background: #fff;
}

.level-card {
  border-top: 3px solid #2f7cf6;
}

.level-card.is-skill {
  border-top-color: #1d8d73;
}

.level-card.is-business {
  border-top-color: #d48806;
}

.node-head,
.risk-domain-head,
.risk-group-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
}

.node-head h3,
.node-head h4,
.risk-domain-head h3 {
  margin: 0;
  color: #1f2937;
  font-weight: 700;
}

.node-head h3,
.risk-domain-head h3 {
  font-size: 16px;
}

.node-head h4 {
  font-size: 14px;
}

.node-actions {
  margin-left: auto;
}

.node-mark {
  flex: none;
  height: 22px;
  padding: 0 8px;
  border-radius: 4px;
  background: #eef5ff;
  color: #2f7cf6;
  font-size: 12px;
  font-weight: 700;
  line-height: 22px;
}

.node-mark.is-second {
  background: #f3f4f6;
  color: #4b5563;
}

.item-branch,
.detail-branch {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.item-branch {
  margin: 0 14px 14px 28px;
  padding-left: 14px;
  border-left: 2px solid #dbe7f8;
}

.item-card {
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  background: #f8fafc;
}

.item-explain,
.risk-result,
.branch-empty {
  margin: 0;
  color: #6b7280;
  font-size: 13px;
  line-height: 20px;
}

.item-explain {
  padding: 0 14px 4px 46px;
}

.detail-branch {
  margin: 0 14px 14px 28px;
  padding-left: 12px;
  border-left: 2px solid #e5e7eb;
}

.detail-card {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 10px 12px;
  border-radius: 6px;
  background: #fff;
}

.detail-card p,
.risk-copy p {
  flex: 1;
  margin: 0;
  color: #374151;
  font-size: 13px;
  line-height: 20px;
}

.detail-side {
  flex: none;
}

.rules-score {
  color: #e11d48;
  font-weight: 700;
}

.branch-empty {
  padding: 4px 0 8px;
}

.branch-empty.is-page {
  padding: 32px 0;
  text-align: center;
}

.risk-board {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.risk-group {
  margin: 0 14px 14px;
  padding: 12px;
  border-radius: 8px;
  background: #f8fafc;
}

.risk-group-head {
  padding: 0 0 8px;
}

.risk-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.risk-copy {
  flex: 1;
  min-width: 0;
}

.risk-copy .risk-result {
  margin-top: 4px;
}

.rules-severity {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 8px;
  border-radius: 4px;
  font-size: 12px;
  line-height: 1;
}

.rules-severity.一般问题 {
  color: #2f7cf6;
  background: #eef5ff;
}

.rules-severity.严重问题 {
  color: #e11d48;
  background: #fff1f3;
}

.rules-edit,
.rules-delete,
.rules-add {
  height: 28px;
  margin-left: 0;
  padding: 0 10px;
  background: #fff;
  border-radius: 4px;
}

.rules-edit {
  color: #3b8ff0;
  border: 1px solid #d6e6fb;
}

.rules-edit:hover,
.rules-edit:focus {
  color: #fff;
  background: #6eb0f5;
  border-color: #6eb0f5;
}

.rules-delete {
  color: #e11d48;
  border: 1px solid #f3c3cb;
}

.rules-delete:hover,
.rules-delete:focus {
  color: #fff;
  background: #e11d48;
  border-color: #e11d48;
}

.rules-add {
  color: #2f7cf6;
  border: 1px dashed #b9d6fb;
}

.rules-add:hover,
.rules-add:focus {
  color: #2f7cf6;
  background: #eef5ff;
  border-color: #8eb6f5;
}

.rules-hint {
  margin: 0 0 16px;
  color: #6b7280;
  font-size: 12px;
  line-height: 18px;
}

.rules-parent {
  color: #1f2937;
  font-weight: 600;
}

.rules-dialog-form :deep(.el-select),
.rules-dialog-form :deep(.el-input-number) {
  width: 100%;
}

@media (max-width: 760px) {
  .rules-page {
    height: auto;
    min-height: calc(100vh - 124px);
    margin-bottom: -12px;
  }

  .node-head,
  .detail-card {
    flex-wrap: wrap;
  }

  .node-actions {
    margin-left: 0;
  }
}
</style>
