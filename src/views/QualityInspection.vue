<script setup>
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { inspectionRecords } from '@/data/inspectionRecords'
import rewindIcon from '@/assets/快退15s-copy.svg'
import forwardIcon from '@/assets/快进15s-copy.svg'
import { voiceScoreStandard } from '@/data/voiceScoreStandard'

const route = useRoute()
const record = computed(() => inspectionRecords.find((item) => item.id === route.params.id) || inspectionRecords[0])
const duration = computed(() => record.value.duration)
const current = ref(Math.min(18, record.value.duration))
const playing = ref(false)
const volume = ref(72)
const muted = ref(false)
const audioName = computed(() => record.value.name)
const recordedAt = computed(() => record.value.recordedAt)
let volumeBeforeMute = 72
const activeSheet = ref('analysis')
let timer = 0

const sheets = [
  { id: 'analysis', label: '质检分析' },
  { id: 'score', label: '质检得分' },
]

const sheetIndex = computed(() => sheets.findIndex((item) => item.id === activeSheet.value))

function goToSheet(index) {
  if (index < 0 || index >= sheets.length) return
  activeSheet.value = sheets[index].id
}

const messages = [
  { role: 'agent', at: 2, text: '您好，这里是云南高速 ETC 客服，工号 1028，请问有什么可以帮您？' },
  { role: 'customer', at: 11, text: '昨天晚上我在昆石高速出口被扣了两次费。' },
  { role: 'agent', at: 18, text: '您先别着急，我帮您查一下通行记录。请说一下车牌号。' },
  { role: 'customer', at: 26, text: '云A·D3921。' },
  { role: 'agent', at: 34, text: '查到 11 月 17 日 21:06 有一笔通行扣费，金额 37 元。另一笔是相邻门架的重复记录。' },
  { role: 'customer', at: 48, text: '那重复的这笔什么时候退？' },
  { role: 'agent', at: 55, text: '重复扣费会在 3 个工作日内原路退回。今天先给您登记。' },
  { role: 'customer', at: 68, text: '好的，谢谢。' },
]

const analysisFields = [
  {
    label: '用户问题',
    value: '用户反馈在昆石高速出口出现重复扣费，咨询重复费用的退回处理。',
  },
  { label: '用户诉求', value: '核实重复扣费并办理退费' },
  {
    label: '坐席回复',
    value: '已核对通行记录，说明重复扣费将于 3 个工作日内原路退回，并完成登记。',
  },
  { label: '处理意见', value: '建议跟进退款状态，并保留质检工单记录。' },
]

const fullScore = 100
const matchedRuleStarts = [
  { start: '5、首尾语不完整', reason: '来电人挂机，结束语未完成。' },
  { start: '2、不能够感知/判断客户的情绪变化', reason: '已告知处理路径，但禁用未解除，来电人随后挂机。' },
]

const scoreCatalog = voiceScoreStandard.map((group, groupIndex) => ({
  id: `g${groupIndex}`,
  name: group.name,
  items: group.items.map((item, itemIndex) => ({
    id: `g${groupIndex}-i${itemIndex}`,
    name: item.name,
    rules: item.rules.map((rule, ruleIndex) => {
      const score = rule.score === '' ? null : Number(rule.score)
      const hit = matchedRuleStarts.find((entry) => rule.text.startsWith(entry.start))
      return {
        id: `g${groupIndex}-i${itemIndex}-r${ruleIndex}`,
        text: rule.text,
        score: Number.isFinite(score) ? score : null,
        reason: hit?.reason || '',
      }
    }),
  })),
}))

function menuName(name) {
  return name.replace(/（.*?）/g, '').trim()
}

const allRules = scoreCatalog.flatMap((group) =>
  group.items.flatMap((item) =>
    item.rules
      .filter((rule) => rule.score !== null)
      .map((rule) => ({
        ...rule,
        groupId: group.id,
        groupName: menuName(group.name),
        itemId: item.id,
        itemName: menuName(item.name),
        standard: itemStandard(item.name),
        path: `${menuName(group.name)} / ${menuName(item.name)}`,
      })),
  ),
)
const initialRuleIds = allRules.filter((rule) => rule.reason).map((rule) => rule.id)
const systemRules = allRules.filter((rule) => initialRuleIds.includes(rule.id))

function deductionRows(rules) {
  const rows = new Map()
  rules.forEach((rule) => {
    const current = rows.get(rule.itemId) || {
      id: rule.itemId,
      name: rule.itemName,
      typeName: rule.groupName,
      standard: -Math.abs(rule.standard),
      deducted: 0,
      details: [],
    }
    current.deducted += rule.score
    current.details.push(rule)
    rows.set(rule.itemId, current)
  })
  return [...rows.values()]
}

const systemScoreRows = deductionRows(systemRules)

function categoryCap(name) {
  const matched = name.match(/（-(\d+)）/)
  return matched ? Number(matched[1]) : 0
}

function itemStandard(name) {
  const matched = name.match(/（(\d+)\s*分?）/)
  return matched ? Number(matched[1]) : 0
}

function categoryProgress(rules) {
  return scoreCatalog.map((group) => {
    const cap = categoryCap(group.name)
    const deducted = rules
      .filter((rule) => rule.groupId === group.id)
      .reduce((sum, rule) => sum + Math.abs(rule.score), 0)
    const remain = Math.max(0, cap - deducted)
    return {
      id: group.id,
      name: menuName(group.name),
      cap,
      remain,
      percent: cap ? Math.round((remain / cap) * 100) : 0,
    }
  })
}

const systemCategories = categoryProgress(systemRules)
const manualRuleIds = ref([...initialRuleIds])
const selectedRuleIds = ref([...initialRuleIds])
const reviewOpen = ref(false)
const scoreView = ref('system')
const expandedNodes = ref({})

function isOpen(id) {
  return Boolean(expandedNodes.value[id])
}

function toggleNode(id) {
  expandedNodes.value = { ...expandedNodes.value, [id]: !expandedNodes.value[id] }
}
const manualRules = computed(() => allRules.filter((rule) => manualRuleIds.value.includes(rule.id)))
const manualScoreRows = computed(() => deductionRows(manualRules.value))
const manualCategories = computed(() => categoryProgress(manualRules.value))
const systemScore = computed(() => fullScore + systemRules.reduce((sum, rule) => sum + rule.score, 0))
const manualScore = computed(() => fullScore + manualRules.value.reduce((sum, rule) => sum + rule.score, 0))
const displayedManualScore = computed(() => reviewOpen.value ? manualScore.value : 100)
const combinedScore = computed(() => reviewOpen.value
  ? Math.round((systemScore.value + manualScore.value) / 2)
  : systemScore.value)
const currentScore = computed(() => scoreView.value === 'system' ? systemScore.value : manualScore.value)
const currentRuleCount = computed(() => scoreView.value === 'system' ? systemRules.length : manualRules.value.length)
const scoreGrade = computed(() => {
  if (currentScore.value >= 90) return '服务表现良好'
  if (currentScore.value >= 80) return '需要关注'
  return '存在服务风险'
})
function isRuleSelected(id) {
  return selectedRuleIds.value.includes(id)
}

function syncManualRules(ids) {
  selectedRuleIds.value = ids
  manualRuleIds.value = [...ids]
}

function toggleRule(id) {
  syncManualRules(isRuleSelected(id)
    ? selectedRuleIds.value.filter((item) => item !== id)
    : [...selectedRuleIds.value, id])
}

function removeManualRow(row) {
  const removeIds = new Set(row.details.map((item) => item.id))
  syncManualRules(selectedRuleIds.value.filter((id) => !removeIds.has(id)))
}

function openManualReview() {
  reviewOpen.value = true
  scoreView.value = 'manual'
}

const activeIndex = computed(() => {
  let index = 0
  messages.forEach((item, itemIndex) => {
    if (item.at <= current.value) index = itemIndex
  })
  return index
})

function clock(value) {
  const whole = Math.max(0, Math.floor(value))
  const minutes = String(Math.floor(whole / 60)).padStart(2, '0')
  const seconds = String(whole % 60).padStart(2, '0')
  return `${minutes}:${seconds}`
}

function stopPlayback() {
  playing.value = false
  window.clearInterval(timer)
}

function togglePlayback() {
  if (playing.value) {
    stopPlayback()
    return
  }
  if (current.value >= duration.value) current.value = 0
  playing.value = true
  timer = window.setInterval(() => {
    const next = current.value + 0.25
    if (next >= duration.value) {
      current.value = duration.value
      stopPlayback()
      return
    }
    current.value = Number(next.toFixed(2))
  }, 250)
}

function seek(event) {
  current.value = Number(event.target.value)
}

function jump(seconds) {
  current.value = Math.min(duration.value, Math.max(0, Number((current.value + seconds).toFixed(2))))
}

function skipToEnd() {
  current.value = duration.value
  stopPlayback()
}

function setVolume(event) {
  const next = Number(event.target.value)
  volume.value = next
  muted.value = next === 0
  if (next > 0) volumeBeforeMute = next
}

function toggleMute() {
  if (muted.value || volume.value === 0) {
    volume.value = volumeBeforeMute || 72
    muted.value = false
    return
  }
  volumeBeforeMute = volume.value
  muted.value = true
}

watch(() => record.value.id, () => {
  stopPlayback()
  current.value = Math.min(18, duration.value)
})

onUnmounted(stopPlayback)
</script>

<template>
  <section class="qi-page">
    <div class="qi-workspace">
      <section class="qi-main" aria-label="录音与转写">
        <div class="qi-audio">
          <div class="qi-audio-head">
            <div class="qi-audio-info">
              <p class="qi-audio-meta">
                <span>音频名称</span>
                <strong :title="audioName">{{ audioName }}</strong>
              </p>
              <p class="qi-audio-meta">
                <span>时间</span>
                <time :datetime="recordedAt.replace(' ', 'T')">{{ recordedAt }}</time>
              </p>
            </div>
            <div class="qi-volume">
              <input
                class="qi-volume-range"
                type="range"
                min="0"
                max="100"
                :value="muted ? 0 : volume"
                :style="{ '--volume': `${muted ? 0 : volume}%` }"
                aria-label="音量"
                @input="setVolume"
              />
              <button type="button" class="qi-volume-button" :aria-label="muted ? '取消静音' : '静音'" @click="toggleMute">
                <svg v-if="muted || volume === 0" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M4 9.4v5.2h3.1L11.6 18V6L7.1 9.4H4z" fill="currentColor" />
                  <path d="M15.2 10.1 19 13.9M19 10.1l-3.8 3.8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
                </svg>
                <svg v-else viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M3.4 9.4v5.2h3.2L11.2 18V6L6.6 9.4H3.4z" fill="currentColor" />
                  <path d="M14.1 9.2a3.6 3.6 0 0 1 0 5.6M16.5 6.9a6.4 6.4 0 0 1 0 10.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
                </svg>
              </button>
            </div>
          </div>
          <div class="qi-player">
            <button type="button" class="qi-icon-button" aria-label="后退15秒" @click="jump(-15)">
              <img :src="rewindIcon" alt="" />
            </button>
            <button type="button" class="qi-icon-button is-main" :aria-label="playing ? '暂停' : '播放'" @click="togglePlayback">
              <svg v-if="playing" viewBox="0 0 24 24" aria-hidden="true">
                <rect x="6" y="4.5" width="3.4" height="15" rx="1.1" fill="currentColor" />
                <rect x="14.6" y="4.5" width="3.4" height="15" rx="1.1" fill="currentColor" />
              </svg>
              <svg v-else viewBox="0 0 24 24" aria-hidden="true">
                <path d="M8.2 5.1v13.8l10.6-6.9L8.2 5.1z" fill="currentColor" />
              </svg>
            </button>
            <button type="button" class="qi-icon-button" aria-label="前进15秒" @click="jump(15)">
              <img :src="forwardIcon" alt="" />
            </button>
            <span class="qi-clock">{{ clock(current) }}</span>
            <input
              class="qi-range"
              type="range"
              :min="0"
              :max="duration"
              :value="current"
              :style="{ '--progress': `${(current / duration) * 100}%` }"
              aria-label="播放进度"
              @input="seek"
            />
            <span class="qi-clock">{{ clock(duration) }}</span>
            <button type="button" class="qi-icon-button" aria-label="跳到结尾" @click="skipToEnd">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <path d="M6 7.2 11 12 6 16.8M13 7.2 18 12l-5 4.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>
          </div>
        </div>

        <div class="qi-dialog" aria-label="转写文本">
          <article
            v-for="(item, index) in messages"
            :key="item.at"
            class="qi-message"
            :class="[item.role, { 'is-active': index === activeIndex }]"
          >
            <div class="qi-meta"><span>{{ item.role === 'agent' ? '坐席' : '客户' }}</span><time>{{ clock(item.at) }}</time></div>
            <p>{{ item.text }}</p>
          </article>
        </div>
      </section>

      <aside class="qi-side" aria-label="质检结果">
        <div class="qi-side-header">
          <div>
            <strong>{{ activeSheet === 'analysis' ? '质检分析' : '质检得分' }}</strong>
          </div>
          <span class="qi-result-status"><i></i>已完成</span>
        </div>
        <nav class="qi-pager" aria-label="质检分页">
          <button
            v-for="(sheet, index) in sheets"
            :key="sheet.id"
            type="button"
            :class="{ 'is-current': index === sheetIndex }"
            :aria-current="index === sheetIndex ? 'page' : undefined"
            @click="goToSheet(index)"
          >
            {{ sheet.label }}
          </button>
        </nav>

        <div v-if="activeSheet === 'analysis'" class="qi-sheet qi-analysis-sheet" role="tabpanel">
          <div class="qi-kpi-grid">
            <div class="qi-kpi"><span>风险等级</span><strong class="is-warning">中风险</strong><small>需要复核</small></div>
            <div class="qi-kpi"><span>命中规则</span><strong>2</strong><small>已识别</small></div>
          </div>
          <div class="qi-section-title"><span>分析结论</span><em>AI 识别</em></div>
          <div class="qi-analysis-summary">
            <div class="qi-summary-icon">!</div>
            <div><strong>发现 2 项服务风险</strong><p>建议重点复核首尾语完整性和客户情绪感知。</p></div>
          </div>
          <div class="qi-section-title"><span>通话要点</span><em>4 项</em></div>
          <dl class="qi-fields">
            <div v-for="field in analysisFields" :key="field.label">
              <dt>{{ field.label }}</dt>
              <dd :class="{ 'is-empty': !field.value }">{{ field.value || '暂无' }}</dd>
            </div>
          </dl>
        </div>

        <div v-else-if="activeSheet === 'score'" class="qi-sheet qi-score-sheet" role="tabpanel">
          <div class="qi-score-hero qi-score-summary">
            <div class="qi-score-stat"><span>系统得分</span><strong>{{ systemScore }}<small>分</small></strong></div>
            <div class="qi-score-stat"><span>人工得分</span><strong>{{ reviewOpen ? displayedManualScore : '-' }}<small v-if="reviewOpen">分</small></strong></div>
            <div class="qi-score-stat is-combined"><span>综合得分</span><strong>{{ combinedScore }}<small>分</small></strong></div>
          </div>
          <div class="qi-score-switch">
            <button type="button" :class="{ 'is-active': scoreView === 'system' }" @click="scoreView = 'system'">查看系统得分</button>
            <button v-if="reviewOpen" type="button" :class="{ 'is-active': scoreView === 'manual' }" @click="scoreView = 'manual'">查看人工得分</button>
            <button v-else type="button" class="is-action" @click="openManualReview">进入人工复核</button>
          </div>
          <template v-if="scoreView === 'system'">
            <div class="qi-section-title"><span>系统扣分</span></div>
            <ul class="qi-category-bars" aria-label="一级目录">
              <li v-for="category in systemCategories" :key="category.id">
                <div class="qi-category-meta"><span>{{ category.name }}</span><b>{{ category.remain }}/{{ category.cap }}</b></div>
                <div class="qi-category-track"><i :style="{ width: `${category.percent}%` }"></i></div>
              </li>
            </ul>
            <div class="qi-section-title"><span>扣分明细</span><em>{{ systemScoreRows.length }} 项</em></div>
            <p v-if="!systemScoreRows.length" class="qi-empty">暂无扣分细则</p>
            <div v-else class="qi-score-table-wrap">
              <table class="qi-score-table">
                <thead>
                  <tr>
                    <th>规则名称</th>
                    <th>规则类型</th>
                    <th>标准分值</th>
                    <th>得分</th>
                    <th>扣分细则</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in systemScoreRows" :key="row.id">
                    <td class="is-name">{{ row.name }}</td>
                    <td><span class="qi-rule-type">{{ row.typeName }}</span></td>
                    <td class="is-standard">{{ row.standard }}</td>
                    <td class="is-minus">{{ row.deducted }}</td>
                    <td>
                      <el-popover placement="left-start" :width="280" trigger="click" popper-class="qi-rule-popover">
                        <template #reference>
                          <button type="button" class="qi-rule-detail" aria-label="查看扣分细则">
                            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.25" /><path d="M12 11v5M12 8h.01" /></svg>
                          </button>
                        </template>
                        <ul class="qi-rule-pop">
                          <li v-for="detail in row.details" :key="detail.id">
                            <p>{{ detail.text }}</p>
                            <b>{{ detail.score }}</b>
                          </li>
                        </ul>
                      </el-popover>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </template>
          <section v-else class="qi-review" aria-label="人工复核">
            <div class="qi-section-title"><span>人工扣分</span></div>
            <ul class="qi-category-bars" aria-label="一级目录">
              <li v-for="category in manualCategories" :key="category.id"><div class="qi-category-meta"><span>{{ category.name }}</span><b>{{ category.remain }}/{{ category.cap }}</b></div><div class="qi-category-track"><i :style="{ width: `${category.percent}%` }"></i></div></li>
            </ul>
            <div class="qi-section-title qi-section-title-actions">
              <span>扣分明细</span>
              <em>{{ manualScoreRows.length }} 项</em>
              <el-popover placement="bottom-end" :width="320" trigger="click" popper-class="qi-rule-picker">
                <template #reference>
                  <button type="button" class="qi-rule-add">新增规则</button>
                </template>
                <div class="qi-tree is-popover" role="tree">
                  <div v-for="group in scoreCatalog" :key="group.id" class="qi-tree-branch" role="treeitem" :aria-expanded="isOpen(group.id)"><button type="button" class="qi-tree-label" @click="toggleNode(group.id)"><i class="qi-tree-caret" :class="{ 'is-open': isOpen(group.id) }"></i><span>{{ group.name }}</span></button><div v-if="isOpen(group.id)" class="qi-tree-children" role="group"><div v-for="item in group.items" :key="item.id" role="treeitem" :aria-expanded="isOpen(item.id)"><button type="button" class="qi-tree-label is-second" @click="toggleNode(item.id)"><i class="qi-tree-caret" :class="{ 'is-open': isOpen(item.id) }"></i><span>{{ item.name }}</span></button><div v-if="isOpen(item.id)" class="qi-tree-leaves" role="group"><button v-for="rule in item.rules" :key="rule.id" type="button" class="qi-tree-rule" :class="{ 'is-on': isRuleSelected(rule.id), 'is-plain': rule.score === null }" :disabled="rule.score === null" :aria-pressed="rule.score === null ? undefined : isRuleSelected(rule.id)" @click="toggleRule(rule.id)"><i class="qi-mark" :class="{ 'is-on': isRuleSelected(rule.id) }" aria-hidden="true"></i><span>{{ rule.text }}</span><b v-if="rule.score !== null">{{ rule.score }}</b></button></div></div></div></div>
                </div>
              </el-popover>
            </div>
            <div class="qi-score-table-wrap">
              <table class="qi-score-table is-editable">
                <thead>
                  <tr>
                    <th>规则名称</th>
                    <th>规则类型</th>
                    <th>标准分值</th>
                    <th>得分</th>
                    <th>扣分细则</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-if="!manualScoreRows.length">
                    <td colspan="6" class="is-empty">暂无扣分细则</td>
                  </tr>
                  <tr v-for="row in manualScoreRows" :key="row.id">
                    <td class="is-name">{{ row.name }}</td>
                    <td><span class="qi-rule-type">{{ row.typeName }}</span></td>
                    <td class="is-standard">{{ row.standard }}</td>
                    <td class="is-minus">{{ row.deducted }}</td>
                    <td>
                      <el-popover placement="left-start" :width="280" trigger="click" popper-class="qi-rule-popover">
                        <template #reference>
                          <button type="button" class="qi-rule-detail" aria-label="查看扣分细则">
                            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.25" /><path d="M12 11v5M12 8h.01" /></svg>
                          </button>
                        </template>
                        <ul class="qi-rule-pop">
                          <li v-for="detail in row.details" :key="detail.id">
                            <p>{{ detail.text }}</p>
                            <b>{{ detail.score }}</b>
                          </li>
                        </ul>
                      </el-popover>
                    </td>
                    <td>
                      <button type="button" class="qi-rule-remove" aria-label="删除规则" @click="removeManualRow(row)">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 7h12M9 7V5h6v2M8 7l1 12h6l1-12" /></svg>
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.qi-page {
  width: 100%;
  height: calc(100vh - 136px);
  display: flex;
  flex-direction: column;
  min-height: 0;
  margin-bottom: -16px;
  border-radius: 8px 8px 0 0;
  background: #fff;
  box-shadow: 0 1px 2px rgba(31, 45, 61, 0.04);
  overflow: hidden;
}

.qi-workspace {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(300px, 0.75fr);
}

.qi-main,
.qi-side {
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.qi-main {
  border-right: 1px solid #eef0f3;
}

.qi-audio {
  flex: 0 0 auto;
  padding: 14px 16px;
  border-bottom: 1px solid #eef0f3;
}

.qi-audio-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 12px;
  min-width: 0;
}

.qi-audio-info {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  flex: 1;
}

.qi-audio-meta {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  margin: 0;
}

.qi-audio-meta span {
  flex: 0 0 56px;
  color: #9aa3af;
  font-size: 12px;
}

.qi-audio-meta strong,
.qi-audio-meta time {
  color: #1f2937;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
}

.qi-audio-meta strong {
  overflow: hidden;
  text-overflow: ellipsis;
}

.qi-volume {
  flex: 0 0 136px;
  display: flex;
  align-items: center;
  gap: 4px;
  height: 36px;
  margin-left: auto;
  padding: 0 8px 0 12px;
  border-radius: 999px;
  color: #fff;
  background: #5c636b;
}

.qi-volume-range {
  flex: 1;
  min-width: 0;
  height: 22px;
  margin: 0;
  appearance: none;
  background: transparent;
  cursor: pointer;
}

.qi-volume-range:focus,
.qi-volume-range:focus-visible,
.qi-volume-button:focus,
.qi-volume-button:focus-visible {
  outline: none;
}

.qi-volume-range::-webkit-slider-runnable-track {
  height: 8px;
  border-radius: 999px;
  background: linear-gradient(#fff, #fff) 0 / var(--volume) 100% no-repeat, rgba(255, 255, 255, 0.38);
}

.qi-volume-range::-webkit-slider-thumb {
  appearance: none;
  width: 24px;
  height: 18px;
  margin-top: -5px;
  border: 0;
  border-radius: 999px;
  background: #fff;
}

.qi-volume-range::-moz-range-track {
  height: 8px;
  border: 0;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.38);
}

.qi-volume-range::-moz-range-progress {
  height: 8px;
  border-radius: 999px;
  background: #fff;
}

.qi-volume-range::-moz-range-thumb {
  width: 24px;
  height: 18px;
  border: 0;
  border-radius: 999px;
  background: #fff;
}

.qi-volume-button {
  width: 28px;
  height: 28px;
  flex: none;
  display: grid;
  place-items: center;
  padding: 0;
  color: #fff;
  background: transparent;
}

.qi-volume-button svg {
  display: block;
  width: 24px;
  height: 24px;
}

.qi-player {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 44px;
  padding: 0 14px 0 8px;
  border-radius: 22px;
  color: #fff;
  background: #5c636b;
}

.qi-icon-button {
  width: 28px;
  height: 28px;
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  padding: 0;
  color: #fff;
  background: transparent;
}

.qi-icon-button:hover {
  color: #fff;
  opacity: 0.82;
}

.qi-icon-button:focus,
.qi-icon-button:focus-visible {
  outline: none;
}

.qi-icon-button img,
.qi-icon-button svg {
  display: block;
  width: 22px;
  height: 22px;
  flex: none;
}

.qi-icon-button.is-main {
  width: 34px;
  height: 34px;
}

.qi-icon-button.is-main svg {
  width: 30px;
  height: 30px;
}

.qi-clock {
  flex: 0 0 auto;
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.02em;
}

.qi-range {
  flex: 1;
  min-width: 48px;
  height: 22px;
  margin: 0;
  appearance: none;
  background: transparent;
  cursor: pointer;
}

.qi-range::-webkit-slider-runnable-track {
  height: 8px;
  border-radius: 999px;
  background: linear-gradient(#fff, #fff) 0 / var(--progress) 100% no-repeat, rgba(255, 255, 255, 0.38);
}

.qi-range::-webkit-slider-thumb {
  appearance: none;
  width: 24px;
  height: 18px;
  margin-top: -5px;
  border: 0;
  border-radius: 999px;
  background: #fff;
}

.qi-range::-moz-range-track {
  height: 8px;
  border: 0;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.38);
}

.qi-range::-moz-range-progress {
  height: 8px;
  border-radius: 999px;
  background: #fff;
}

.qi-range::-moz-range-thumb {
  width: 24px;
  height: 18px;
  border: 0;
  border-radius: 999px;
  background: #fff;
}

.qi-meta span,
.qi-meta time {
  color: #9aa3af;
  font-size: 12px;
}

.qi-pager {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 16px;
  border-bottom: 1px solid #eef0f3;
}

.qi-pager button {
  padding: 6px 10px;
  border-radius: 4px;
  color: #1f2937;
  background: transparent;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.2;
}

.qi-pager button:hover {
  color: #2f7cf6;
  background: #f3f6fb;
}

.qi-pager button.is-current,
.qi-pager button.is-current:hover {
  color: #fff;
  background: #5ca1ff;
}

.qi-pager button:focus,
.qi-pager button:focus-visible {
  outline: none;
}

.qi-dialog {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px 20px 20px;
  overflow: auto;
  background: #f7f8fa;
}

.qi-message {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  max-width: 86%;
}

.qi-message.customer {
  align-self: flex-end;
  align-items: flex-end;
}

.qi-meta {
  display: flex;
  gap: 8px;
  margin-bottom: 4px;
}

.qi-message p {
  margin: 0;
  padding: 10px 12px;
  border-radius: 8px;
  color: #1f2937;
  background: #fff;
  font-size: 14px;
  line-height: 1.6;
}

.qi-message.customer p {
  background: #e8f1ff;
}

.qi-message.is-active p {
  box-shadow: inset 0 0 0 1px #2f7cf6;
}


.qi-sheet {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 16px;
}

.qi-fields {
  display: grid;
  gap: 12px;
  margin: 0;
}

.qi-fields div {
  display: grid;
  gap: 8px;
  padding: 12px;
  border: 1px solid #e8eaed;
  border-radius: 8px;
  background: #fff;
}

.qi-fields dt {
  width: fit-content;
  padding: 2px 8px;
  border-radius: 4px;
  color: #2f7cf6;
  background: #e8f1ff;
  font-size: 12px;
  font-weight: 700;
  line-height: 20px;
}

.qi-fields dd {
  margin: 0;
  color: #1f2937;
  font-size: 14px;
  font-weight: 500;
  line-height: 1.75;
}

.qi-fields dd.is-empty {
  color: #c0c4cc;
  font-weight: 400;
}

.qi-totals {
  display: flex;
  gap: 10px;
  margin-bottom: 14px;
}

.qi-total {
  display: grid;
  gap: 4px;
  min-width: 88px;
  padding: 10px 14px 12px;
  border-radius: 10px;
  background: #f3f6fb;
  font: inherit;
  text-align: left;
}

button.qi-total {
  cursor: pointer;
}

.qi-total.is-active {
  box-shadow: inset 0 0 0 1px #5ca1ff;
}

.qi-total strong {
  color: #1f2937;
  font-size: 32px;
  line-height: 1;
}

.qi-total span {
  color: #6b7280;
  font-size: 12px;
}

.qi-total.is-manual {
  background: #e8f1ff;
}

.qi-total.is-manual strong {
  color: #2f7cf6;
}

.qi-review-start {
  align-self: center;
  height: 32px;
  padding: 0 14px;
  border-radius: 4px;
  color: #fff;
  background: #5ca1ff;
  font-size: 13px;
  font-weight: 600;
}

.qi-review {
  margin-top: 0;
  padding-top: 0;
}

.qi-score-caption {
  margin: 0 0 8px;
  color: #6b7280;
  font-size: 12px;
}

.qi-category-bars {
  display: grid;
  gap: 12px;
  margin: 0 0 14px;
  padding: 12px 14px;
  border: 1px solid #e8eaed;
  border-radius: 10px;
  list-style: none;
  background: #fff;
}

.qi-category-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
  color: #1f2937;
  font-size: 13px;
}

.qi-category-meta b {
  color: #6b7280;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.qi-category-track {
  height: 8px;
  overflow: hidden;
  border-radius: 999px;
  background: #eef1f6;
}

.qi-category-track i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: #5ca1ff;
}

.qi-deductions {
  display: grid;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.qi-deductions li {
  padding: 14px;
  border: 1px solid #e8eaed;
  border-radius: 10px;
  background: #fff;
}

.qi-deductions .qi-deduction-path {
  margin: 0 0 8px;
  color: #6b7280;
  font-size: 12px;
  line-height: 1.5;
}

.qi-deduction-body {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.qi-deductions p {
  margin: 0;
  color: #1f2937;
  font-size: 13px;
  line-height: 1.75;
}

.qi-deductions b {
  flex: none;
  height: 24px;
  padding: 0 8px;
  border-radius: 999px;
  color: #dc2626;
  background: #fef2f2;
  font-size: 13px;
  line-height: 24px;
  font-variant-numeric: tabular-nums;
}

.qi-empty {
  margin: 0 0 14px;
  color: #9aa3af;
  font-size: 13px;
}

.qi-picker-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 14px;
  padding-right: 8px;
  border: 1px solid #e8eaed;
  border-radius: 8px;
  background: #fff;
}

.qi-picker-head.is-open {
  border-bottom: 0;
  border-radius: 8px 8px 0 0;
}

.qi-picker-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  min-width: 0;
  height: 40px;
  padding: 0 12px;
  color: #1f2937;
  background: transparent;
  font-size: 13px;
  font-weight: 700;
  text-align: left;
}

.qi-tree {
  margin-top: 0;
  border: 1px solid #e8eaed;
  border-radius: 0 0 8px 8px;
  overflow: hidden;
}

.qi-score-confirm {
  flex: none;
  height: 28px;
  padding: 0 12px;
  border-radius: 4px;
  color: #fff;
  background: #5ca1ff;
  font-size: 12px;
  font-weight: 600;
}

.qi-score-confirm:disabled {
  color: #9aa3af;
  background: #f3f4f6;
  cursor: default;
}

.qi-tree-branch + .qi-tree-branch {
  border-top: 1px solid #e8eaed;
}

.qi-tree-label {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 10px 12px;
  color: #1f2937;
  background: #fff;
  font-size: 13px;
  font-weight: 700;
  text-align: left;
}

.qi-tree-label.is-second {
  padding-left: 28px;
  background: #f7f8fa;
  font-weight: 600;
}

.qi-mark {
  width: 14px;
  height: 14px;
  margin-top: 3px;
  flex: none;
  border: 1px solid #c5c9d1;
  border-radius: 2px;
  background: #fff;
  position: relative;
}

.qi-mark.is-on {
  border-color: #5ca1ff;
  background: #5ca1ff;
}

.qi-mark.is-on::after {
  content: '';
  position: absolute;
  left: 4px;
  top: 1px;
  width: 3px;
  height: 7px;
  border: solid #fff;
  border-width: 0 1.5px 1.5px 0;
  transform: rotate(45deg);
}

.qi-tree-caret {
  width: 0;
  height: 0;
  border-top: 4px solid transparent;
  border-bottom: 4px solid transparent;
  border-left: 5px solid #6b7280;
  flex: none;
}

.qi-tree-caret.is-open {
  border-left: 4px solid transparent;
  border-right: 4px solid transparent;
  border-top: 5px solid #6b7280;
  border-bottom: 0;
}

.qi-tree-rule {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  width: 100%;
  padding: 8px 12px 8px 28px;
  border-top: 1px solid #f3f4f6;
  color: #1f2937;
  background: #fff;
  text-align: left;
}

.qi-tree-rule span {
  flex: 1;
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-line;
}

.qi-tree-rule b {
  flex: none;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  color: #dc2626;
  background: #fef2f2;
  font-size: 12px;
  line-height: 22px;
  font-variant-numeric: tabular-nums;
}

.qi-tree-rule.is-on {
  background: #e8f1ff;
}

.qi-tree-rule.is-plain {
  color: #9aa3af;
  cursor: default;
}

/* Right result panel refresh */
.qi-side {
  background: #fbfcfe;
}

.qi-side-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 18px 10px;
  background: #fff;
}

.qi-side-header > div {
  display: grid;
  gap: 4px;
}

.qi-side-header span:first-child {
  color: #8d9aab;
  font-size: 11px;
}

.qi-side-header strong {
  color: #1f2937;
  font-size: 18px;
  line-height: 1.15;
}

.qi-result-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 8px;
  border: 1px solid #ccefe0;
  border-radius: 999px;
  color: #29966b;
  background: #f0fbf6;
  font-size: 11px;
  white-space: nowrap;
}

.qi-result-status i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #37b17c;
}

.qi-pager {
  gap: 4px;
  margin: 0 16px;
  padding: 0;
  border: 0;
  background: #f1f4f8;
  border-radius: 7px;
}

.qi-pager button {
  flex: 1;
  padding: 8px 10px;
  border-radius: 7px;
  color: #718096;
  font-size: 13px;
  font-weight: 600;
}

.qi-pager button.is-current,
.qi-pager button.is-current:hover {
  color: #2f6edb;
  background: #fff;
  box-shadow: 0 1px 4px rgba(49, 84, 134, .12);
}

.qi-sheet {
  padding: 16px 18px 18px;
}

.qi-kpi-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 18px;
}

.qi-kpi {
  min-width: 0;
  display: grid;
  gap: 4px;
  padding: 10px 9px;
  border: 1px solid #e8edf3;
  border-radius: 8px;
  background: #fff;
}

.qi-kpi span,
.qi-kpi small {
  color: #9aa6b6;
  font-size: 10px;
}

.qi-kpi strong {
  color: #1f2937;
  font-size: 18px;
  line-height: 1;
}

.qi-kpi strong.is-warning { color: #d9902f; font-size: 14px; }

.qi-section-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 16px 0 9px;
  color: #43536b;
  font-size: 13px;
  font-weight: 700;
}

.qi-section-title em {
  color: #9aa6b6;
  font-size: 10px;
  font-style: normal;
  font-weight: 400;
}

.qi-section-title-actions {
  justify-content: flex-start;
}

.qi-section-title-actions em {
  margin-left: auto;
}

.qi-analysis-summary {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px;
  border: 1px solid #ffe4b5;
  border-radius: 9px;
  background: #fffaf1;
}

.qi-summary-icon {
  width: 24px;
  height: 24px;
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 7px;
  color: #bd7419;
  background: #ffe9bf;
  font-size: 14px;
  font-weight: 800;
}

.qi-analysis-summary strong {
  display: block;
  color: #73511f;
  font-size: 12px;
}

.qi-analysis-summary p {
  margin: 4px 0 0;
  color: #9b7a4c;
  font-size: 11px;
  line-height: 1.5;
}

.qi-fields { gap: 9px; }
.qi-fields div { gap: 6px; padding: 11px 12px; border-color: #e8edf3; border-radius: 8px; }
.qi-fields dt { padding: 0; color: #8a98aa; background: transparent; font-size: 11px; line-height: 1.3; }
.qi-fields dd { color: #364152; font-size: 12px; line-height: 1.65; }

.qi-score-hero {
  display: flex;
  align-items: center;
  gap: 15px;
  padding: 13px;
  border: 1px solid #e3ebf5;
  border-radius: 10px;
  background: linear-gradient(135deg, #f7fbff 0%, #eef5ff 100%);
}

.qi-score-summary {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  padding: 14px 12px;
}

.qi-score-stat {
  min-width: 0;
  display: grid;
  gap: 8px;
  padding: 4px 10px;
  border-right: 1px solid #dce8f7;
}

.qi-score-stat:last-child { border-right: 0; }
.qi-score-stat span { color: #8a9bb2; font-size: 11px; }
.qi-score-stat strong { color: #275fae; font-size: 25px; line-height: 1; white-space: nowrap; }
.qi-score-stat small { margin-left: 3px; color: #7e9dca; font-size: 11px; font-weight: 500; }
.qi-score-stat.is-combined strong { color: #1d8d73; }
.qi-score-stat.is-combined small { color: #69a695; }

.qi-score-ring {
  width: 86px;
  height: 86px;
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 50%;
  background: conic-gradient(#3c82ef calc(var(--score-percent) * 1%), #dce9fb 0);
  position: relative;
}

.qi-score-ring::before {
  content: '';
  position: absolute;
  inset: 7px;
  border-radius: 50%;
  background: #f7fbff;
}

.qi-score-ring > div {
  position: relative;
  display: flex;
  align-items: baseline;
}

.qi-score-ring strong { color: #245db6; font-size: 26px; line-height: 1; }
.qi-score-ring span { color: #7f9cc5; font-size: 10px; }
.qi-score-copy { display: grid; gap: 4px; }
.qi-score-copy span { color: #8a99ac; font-size: 11px; }
.qi-score-copy strong { color: #245db6; font-size: 16px; }
.qi-score-copy p { margin: 0; color: #8a99ac; font-size: 11px; }

.qi-score-switch {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 12px;
  padding: 4px;
  border-radius: 7px;
  background: #f1f4f8;
}

.qi-score-switch button {
  min-height: 30px;
  flex: 1;
  padding: 0 8px;
  border-radius: 5px;
  color: #738197;
  background: transparent;
  font-size: 11px;
  font-weight: 600;
}

.qi-score-switch button b { margin-left: 3px; font-weight: 700; }
.qi-score-switch button.is-active { color: #2f6edb; background: #fff; box-shadow: 0 1px 4px rgba(49, 84, 134, .12); }
.qi-score-switch button.is-action { color: #2f6edb; background: #e5f0ff; }
.qi-score-switch button { font-size: 11px; }
.qi-score-sheet .qi-section-title { margin-top: 17px; }
.qi-score-sheet .qi-category-bars { margin-bottom: 4px; padding: 11px 12px; border-color: #e8edf3; }
.qi-score-sheet .qi-category-meta { margin-bottom: 5px; font-size: 11px; }
.qi-score-sheet .qi-category-track { height: 6px; }
.qi-score-table-wrap {
  overflow: hidden;
  border: 1px solid #e8edf3;
  border-radius: 8px;
  background: #fff;
}

.qi-score-table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
}

.qi-score-table th,
.qi-score-table td {
  padding: 10px 6px;
  border-bottom: 1px solid #f3f4f6;
  color: #374151;
  font-size: 12px;
  line-height: 1.4;
  text-align: center;
}

.qi-score-table th {
  background: #f3f4f6;
  color: #6b7280;
  font-weight: 600;
}

.qi-score-table th:first-child,
.qi-score-table td.is-name {
  text-align: left;
}

.qi-score-table th:nth-child(1),
.qi-score-table td:nth-child(1) { width: auto; }
.qi-score-table th:nth-child(2),
.qi-score-table td:nth-child(2) { width: 84px; }
.qi-score-table th:nth-child(3),
.qi-score-table td:nth-child(3) { width: 64px; }
.qi-score-table th:nth-child(4),
.qi-score-table td:nth-child(4) { width: 48px; }
.qi-score-table th:nth-child(5),
.qi-score-table td:nth-child(5) { width: 64px; }

.qi-score-table.is-editable th:nth-child(2),
.qi-score-table.is-editable td:nth-child(2) { width: 76px; }
.qi-score-table.is-editable th:nth-child(3),
.qi-score-table.is-editable td:nth-child(3) { width: 68px; }
.qi-score-table.is-editable th:nth-child(4),
.qi-score-table.is-editable td:nth-child(4) { width: 44px; }
.qi-score-table.is-editable th:nth-child(5),
.qi-score-table.is-editable td:nth-child(5) { width: 68px; }
.qi-score-table.is-editable th:nth-child(6),
.qi-score-table.is-editable td:nth-child(6) { width: 44px; }

.qi-score-table td.is-empty {
  color: #9aa3af;
  text-align: center;
}

.qi-rule-add {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 24px;
  margin-left: 8px;
  padding: 0 8px;
  border-radius: 4px;
  color: #2f7cf6;
  background: #e8f3ff;
  font-size: 12px;
  font-weight: 600;
  vertical-align: middle;
}

.qi-rule-add:hover,
.qi-rule-add:focus {
  color: #fff;
  background: #6eb0f5;
}

.qi-tree.is-popover {
  max-height: 360px;
  overflow: auto;
  border: 0;
  border-radius: 0;
}

.qi-rule-remove {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border-radius: 4px;
  color: #e15b64;
  background: #fff1f0;
}

.qi-rule-remove svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.qi-rule-remove:hover,
.qi-rule-remove:focus {
  color: #fff;
  background: #e15b64;
}

.qi-rule-type {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  max-width: 100%;
  height: 22px;
  padding: 0 8px;
  border-radius: 4px;
  color: #2f7cf6;
  background: #e8f3ff;
  font-size: 12px;
  line-height: 1;
  white-space: nowrap;
}

.qi-score-table td.is-standard {
  color: #1f2937;
  font-variant-numeric: tabular-nums;
}

.qi-score-table td.is-minus {
  color: #dc2626;
  font-variant-numeric: tabular-nums;
}

.qi-score-table tbody tr:last-child td {
  border-bottom: 0;
}

.qi-rule-detail {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border-radius: 4px;
  color: #3b8ff0;
  background: #f3f8ff;
}

.qi-rule-detail svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
}

.qi-rule-detail:hover,
.qi-rule-detail:focus {
  color: #fff;
  background: #6eb0f5;
}

.qi-score-sheet .qi-deductions { gap: 8px; }
.qi-score-sheet .qi-deductions li { padding: 10px 11px; border-color: #e8edf3; }
.qi-score-sheet .qi-deductions p { font-size: 11px; line-height: 1.55; }
.qi-score-sheet .qi-deductions .qi-deduction-path { margin-bottom: 5px; font-size: 10px; }
.qi-score-sheet .qi-deductions b { height: 21px; line-height: 21px; font-size: 11px; }

@media (max-width: 900px) {
  .qi-kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@media (max-width: 560px) {
  .qi-side-header { padding-left: 14px; padding-right: 14px; }
  .qi-pager { margin-left: 12px; margin-right: 12px; }
  .qi-sheet { padding-left: 14px; padding-right: 14px; }
  .qi-score-summary { gap: 2px; padding-left: 8px; padding-right: 8px; }
  .qi-score-stat { padding-left: 6px; padding-right: 6px; }
  .qi-score-stat strong { font-size: 20px; }
  .qi-kpi-grid { gap: 6px; }
  .qi-kpi { padding: 8px 7px; }
  .qi-kpi strong { font-size: 16px; }
  .qi-kpi strong.is-warning { font-size: 12px; }
}

@media (max-width: 900px) {
  .qi-page {
    height: auto;
    min-height: calc(100vh - 136px);
    margin-bottom: -16px;
  }

  .qi-workspace,
  .qi-main {
    display: flex;
    flex-direction: column;
    border-right: 0;
  }

  .qi-dialog,
  .qi-sheet {
    min-height: 320px;
  }
}

@media (max-width: 760px) {
  .qi-page {
    min-height: calc(100vh - 124px);
    margin-bottom: -12px;
  }
}
</style>

<style>
.qi-rule-popover {
  padding: 10px 12px;
}

.qi-rule-picker {
  padding: 0;
}

.qi-rule-pop {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.qi-rule-pop li {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.qi-rule-pop p {
  margin: 0;
  color: #374151;
  font-size: 12px;
  line-height: 1.6;
}

.qi-rule-pop b {
  flex: none;
  color: #dc2626;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
</style>
