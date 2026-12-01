<script setup>
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import { qualityScoreSummary, qualityScoreDistribution, frequencyOrder } from '@/data/qualityStatisticsOverview'
import {
  dailyRiskCounts,
  hourlyRiskCounts,
  deductionModules,
  defaultStatRange,
  profilesInRange,
} from '@/data/inspectionStats'

const pagerLocale = {
  ...zhCn,
  el: {
    ...zhCn.el,
    pagination: {
      ...zhCn.el.pagination,
      goto: '跳至',
      pagesize: ' 条/页',
    },
  },
}

const draftRange = ref([...defaultStatRange])
const appliedRange = ref([...defaultStatRange])
const selectedItem = ref('')
const page = ref(1)
const pageSize = ref(10)
const hoverIndex = ref(-1)

const rows = computed(() => profilesInRange(appliedRange.value))
const periodLabel = computed(() => {
  const [start, end] = appliedRange.value
  if (!start || !end) return '全部时间'
  return `${start} 至 ${end}`
})

const singleDay = computed(() => {
  const [start, end] = appliedRange.value
  return Boolean(start && end && start === end)
})
const daily = computed(() => (singleDay.value ? hourlyRiskCounts(rows.value, appliedRange.value[0]) : dailyRiskCounts(rows.value)))
const modules = computed(() => deductionModules(rows.value))
const deductionCount = computed(() => modules.value.reduce((sum, item) => sum + item.count, 0))

const scoreView = ref('ability')
const expandedDetails = ref(false)
const openGroups = ref(new Set(['服务能力']))
const openItems = ref(new Set(['wording']))
const detailOpen = ref(false)
const activeDetail = ref(null)
const rosePlot = ref(null)
const roseBoardWidth = ref(460)
let roseObserver

const summary = computed(() => qualityScoreSummary(rows.value))
const distribution = computed(() => qualityScoreDistribution(rows.value))
const ruleTree = computed(() => frequencyOrder(summary.value.groups).map((group) => ({
  ...group,
  items: frequencyOrder(group.items),
})))
const selectedItemName = computed(() => summary.value.groups.flatMap((group) => group.items)
  .find((item) => item.id === selectedItem.value)?.name || '')
const topItemNames = computed(() => summary.value.topItems.map((item) => item.name).join('、'))

function percentage(value, total) {
  return total ? (value / total * 100).toFixed(1) : '0.0'
}

onMounted(() => {
  if (!rosePlot.value) return
  const measure = () => {
    if (rosePlot.value) roseBoardWidth.value = Math.max(300, Math.round(rosePlot.value.clientWidth))
  }
  measure()
  if (typeof ResizeObserver !== 'undefined') {
    roseObserver = new ResizeObserver(measure)
    roseObserver.observe(rosePlot.value)
  }
})
onBeforeUnmount(() => roseObserver?.disconnect())
watch(pageSize, () => { page.value = 1 })


const riskSeries = [
  { key: 'general', name: '一般问题', color: '#2f7cf6' },
  { key: 'severe', name: '严重问题', color: '#e11d48' },
]
const hiddenSeries = ref({})

function toggleSeries(key) {
  hiddenSeries.value = { ...hiddenSeries.value, [key]: !hiddenSeries.value[key] }
}

function seriesVisible(key) {
  return !hiddenSeries.value[key]
}

function countAxis(maxCount) {
  const max = Math.max(4, maxCount)
  const step = max <= 5 ? 1 : Math.ceil(max / 4)
  const top = Math.ceil(max / step) * step
  const ticks = []
  for (let value = 0; value <= top; value += step) ticks.push(value)
  return { max: top, ticks }
}

const lineModel = computed(() => {
  const days = daily.value
  if (!days.length) return null
  const width = 640
  const height = 240
  const pad = { left: 36, right: 16, top: 16, bottom: 32 }
  const innerW = width - pad.left - pad.right
  const innerH = height - pad.top - pad.bottom
  const peak = Math.max(...days.flatMap((day) => [day.general, day.severe]))
  const axis = countAxis(peak)
  const xAt = (index) => pad.left + (days.length === 1 ? innerW / 2 : (innerW * index) / (days.length - 1))
  const yAt = (count) => pad.top + ((axis.max - count) / axis.max) * innerH
  const points = days.map((day, index) => ({
    ...day,
    x: xAt(index),
    generalY: yAt(day.general),
    severeY: yAt(day.severe),
  }))
  const baseline = pad.top + innerH
  const labelIndexes = new Set(points.map((point, index) => {
    if (point.hour != null) return point.hour % 2 === 0 ? index : -1
    const step = Math.max(1, Math.ceil(points.length / 6))
    return index % step === 0 || index === points.length - 1 ? index : -1
  }))
  const series = riskSeries.map((item) => ({
    ...item,
    line: points.map((point, index) => `${index ? 'L' : 'M'}${point.x},${point[`${item.key}Y`]}`).join(' '),
  }))
  return {
    width,
    height,
    pad,
    baseline,
    yAt,
    points,
    series,
    yTicks: axis.ticks,
    xLabels: points.filter((_, index) => labelIndexes.has(index)),
  }
})

const hoverPoint = computed(() => lineModel.value?.points[hoverIndex.value] || null)
const tipAlign = computed(() => {
  const model = lineModel.value
  const point = hoverPoint.value
  if (!model || !point) return 'center'
  if (point.x < 90) return 'start'
  if (point.x > model.width - 90) return 'end'
  return 'center'
})

function pieSlice(cx, cy, radius, start, end) {
  const sweep = end - start
  if (sweep <= 0) return ''
  if (sweep >= Math.PI * 2 - 0.001) {
    return `M ${cx} ${cy - radius} A ${radius} ${radius} 0 1 1 ${cx - 0.01} ${cy - radius} Z`
  }
  const large = sweep > Math.PI ? 1 : 0
  const x1 = cx + radius * Math.cos(start)
  const y1 = cy + radius * Math.sin(start)
  const x2 = cx + radius * Math.cos(end)
  const y2 = cy + radius * Math.sin(end)
  return `M ${cx} ${cy} L ${x1} ${y1} A ${radius} ${radius} 0 ${large} 1 ${x2} ${y2} Z`
}


const pieModel = computed(() => {
  const slots = modules.value.flatMap((module) => module.items
    .filter((item) => item.count)
    .map((item) => ({ ...item, module: module.name, moduleColor: module.color, moduleCount: module.count })))
  const width = roseBoardWidth.value
  const height = 272
  const radius = Math.min(108, width * 0.215)
  const board = { width, height, radius, cx: width / 2, cy: height / 2 }
  if (!slots.length) return { board, groups: [], petals: [], callouts: [] }
  const maxCount = Math.max(...slots.map((item) => item.count))
  const { cx, cy } = board
  const sweep = Math.PI * 2 / slots.length
  const groups = []
  const petals = []
  let angle = -Math.PI / 2
  slots.forEach((item) => {
    const start = angle
    const end = angle + sweep
    const current = groups[groups.length - 1]
    if (!current || current.name !== item.module) {
      groups.push({ name: item.module, color: item.moduleColor, count: item.moduleCount, start, end })
    } else current.end = end
    const petalRadius = Math.max(8, item.count / maxCount * radius)
    petals.push({ ...item, key: item.id, d: pieSlice(cx, cy, petalRadius, start, end) })
    angle = end
  })
  const callouts = groups.map((group) => {
    const mid = (group.start + group.end) / 2
    const cos = Math.cos(mid)
    const sin = Math.sin(mid)
    const side = cos >= 0 ? 1 : -1
    const rimX = cx + cos * radius
    const rimY = cy + sin * radius
    const jointX = cx + cos * (radius + 12)
    const jointY = cy + sin * (radius + 12)
    const sideX = cx + side * (radius + 15)
    const endX = sideX + side * 8
    const y = Math.max(24, Math.min(height - 28, cy + sin * (radius + 24)))
    return {
      key: group.name,
      name: group.name,
      color: group.color,
      count: group.count,
      percent: deductionCount.value ? Math.round(group.count / deductionCount.value * 100) : 0,
      anchor: side > 0 ? 'start' : 'end',
      rimX, rimY, y,
      textX: endX + side * 5,
      points: [[rimX, rimY], [jointX, jointY], [sideX, jointY], [sideX, y], [endX, y]]
        .map((point) => point.join(',')).join(' '),
    }
  })
  groups.forEach((group) => { group.d = pieSlice(cx, cy, radius, group.start, group.end) })
  return { board, groups, petals, callouts }
})

const riskRank = { 严重问题: 0, 一般问题: 1, 正常: 2 }

const visibleRows = computed(() => {
  return rows.value
    .filter((row) => row.risk !== '正常' && (!selectedItem.value || row.hits.some((hit) => hit.id === selectedItem.value)))
    .sort((left, right) => (riskRank[left.risk] ?? 9) - (riskRank[right.risk] ?? 9) || right.recordedAt.localeCompare(left.recordedAt))
})

const pageRows = computed(() => {
  const start = (page.value - 1) * pageSize.value
  return visibleRows.value.slice(start, start + pageSize.value)
})

const rangeShortcuts = [
  { key: 'today', label: '今日', months: 0 },
  { key: 'month', label: '近一月', months: -1 },
  { key: 'quarter', label: '近三月', months: -3 },
  { key: 'half', label: '近半年', months: -6 },
]

function formatDate(date) {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function shiftMonths(date, months) {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const day = next.getDate()
  next.setMonth(next.getMonth() + months)
  if (next.getDate() !== day) next.setDate(0)
  return next
}

function shortcutRange(months) {
  const end = new Date()
  end.setHours(0, 0, 0, 0)
  const start = months === 0 ? new Date(end) : shiftMonths(end, months)
  return [formatDate(start), formatDate(end)]
}

const activeShortcut = computed(() => {
  const [start, end] = appliedRange.value
  return rangeShortcuts.find((item) => {
    const [from, to] = shortcutRange(item.months)
    return start === from && end === to
  })?.key || ''
})

function applyShortcut(item) {
  draftRange.value = shortcutRange(item.months)
  applySearch()
}

function applySearch() {
  const range = draftRange.value
  appliedRange.value = Array.isArray(range) && range.length === 2 ? [...range] : []
  selectedItem.value = ''
  hoverIndex.value = -1
  page.value = 1
}

function resetSearch() {
  draftRange.value = [...defaultStatRange]
  appliedRange.value = [...defaultStatRange]
  selectedItem.value = ''
  hoverIndex.value = -1
  page.value = 1
}

function onLineMove(event) {
  const model = lineModel.value
  if (!model?.points.length) return
  const rect = event.currentTarget.getBoundingClientRect()
  const x = ((event.clientX - rect.left) / rect.width) * model.width
  let nearest = 0
  let best = Infinity
  model.points.forEach((point, index) => {
    const distance = Math.abs(point.x - x)
    if (distance < best) {
      best = distance
      nearest = index
    }
  })
  hoverIndex.value = nearest
}


function toggleGroup(name) {
  const next = new Set(openGroups.value)
  if (next.has(name)) next.delete(name)
  else next.add(name)
  openGroups.value = next
}

function toggleItem(id) {
  const next = new Set(openItems.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  openItems.value = next
  selectItem(id)
}

function selectItem(id) {
  selectedItem.value = selectedItem.value === id ? '' : id
  page.value = 1
}

function clearItem() {
  selectedItem.value = ''
  page.value = 1
}

function shortRule(text) {
  return text.replace(/^\d+[、.．]\s*/, '').split(/[；。\n]/)[0]
}

function showRuleDetail(group, item, rule) {
  activeDetail.value = { group: group.name, item: item.name, ...rule }
  detailOpen.value = true
}
</script>

<template>
  <section class="stats-page">
    <div class="stats-filter">
      <el-config-provider :locale="zhCn">
        <el-form :inline="true" class="stats-form" @submit.prevent="applySearch">
          <el-form-item label="时间">
            <el-date-picker
              v-model="draftRange"
              type="daterange"
              value-format="YYYY-MM-DD"
              range-separator="至"
              start-placeholder="开始时间"
              end-placeholder="结束时间"
              unlink-panels
              clearable
            />
          </el-form-item>
          <el-form-item class="stats-shortcuts">
            <el-button
              v-for="item in rangeShortcuts"
              :key="item.key"
              class="stat-chip"
              :class="{ 'is-active': activeShortcut === item.key }"
              @click="applyShortcut(item)"
            >{{ item.label }}</el-button>
          </el-form-item>
          <el-form-item>
            <el-button class="stat-query" @click="applySearch">查询</el-button>
            <el-button class="stat-reset" @click="resetSearch">重置</el-button>
          </el-form-item>
        </el-form>
      </el-config-provider>
    </div>

    <div class="stats-result">
      <div class="stats-result-head">
        <h2>智能质检统计结果</h2>
        <p class="stats-period">统计时间 {{ periodLabel }}</p>
      </div>

      <div class="stats-dashboard">
        <article class="stats-card score-card">
          <div class="card-title"><h3>总体得分统计</h3><span class="card-meta">系统评分 · 100分制</span></div>
          <div class="score-top">
            <div>
              <div class="score-label">平均系统得分</div>
              <div class="score-number"><strong>{{ summary.count ? summary.average.toFixed(2) : '—' }}</strong><span>/ 100</span></div>
              <span class="card-meta">{{ summary.count ? '包含正常与问题录音' : '当前区间暂无录音' }}</span>
            </div>
            <div class="score-small-grid">
              <div class="mini-stat"><span>质检总量</span><b>{{ summary.count }}<small> 条</small></b></div>
              <div class="mini-stat"><span>中位数</span><b>{{ summary.median ?? '—' }}</b></div>
              <div class="mini-stat"><span>最高得分</span><b>{{ summary.max ?? '—' }}</b></div>
              <div class="mini-stat"><span>最低得分</span><b>{{ summary.min ?? '—' }}</b></div>
            </div>
          </div>
          <div class="score-subhead">
            <span>{{ scoreView === 'ability' ? '三类能力平均得分' : '系统得分区间分布' }}</span>
            <div class="score-tabs" role="group" aria-label="得分统计图切换">
              <button type="button" :class="{ active: scoreView === 'ability' }" :aria-pressed="scoreView === 'ability'" @click="scoreView = 'ability'">能力得分</button>
              <button type="button" :class="{ active: scoreView === 'distribution' }" :aria-pressed="scoreView === 'distribution'" @click="scoreView = 'distribution'">分数分布</button>
            </div>
          </div>
          <div v-if="scoreView === 'ability'">
            <div v-for="group in summary.groups" :key="group.name" class="ability-row">
              <span>{{ group.name }}</span>
              <div class="ability-track" :title="'得分率 ' + group.rate.toFixed(1) + '%'"><i :style="{ width: group.rate + '%', background: modules.find((item) => item.name === group.name)?.color }"></i></div>
              <div class="ability-value">{{ summary.count ? group.average.toFixed(2) : '—' }}<small> / {{ group.cap }}分</small></div>
            </div>
          </div>
          <div v-else class="score-distribution">
            <div v-for="bucket in distribution" :key="bucket.label" class="distribution-column" :style="{ height: bucket.height + 'px' }" :title="bucket.label + '分：' + bucket.count + '条'"><b>{{ bucket.count }}</b><span>{{ bucket.label }}</span></div>
          </div>
        </article>

        <article class="stats-card analysis-card">
          <div class="card-title"><h3 class="analysis-heading"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h10l4 4v14H5zM14 3v5h5M8 12h8m-8 4h6"/></svg>统计分析结论</h3><span class="card-meta">随统计区间更新</span></div>
          <template v-if="summary.count">
            <div class="analysis-lines">
              <div class="analysis-line"><span class="analysis-label">总体概况</span><p>本期质检 <b>{{ summary.count }}条</b>，系统平均得分 <b>{{ summary.average.toFixed(2) }}分</b>；严重问题 <b>{{ summary.risks.severe }}条</b>，占比 {{ percentage(summary.risks.severe, summary.count) }}%。</p></div>
              <div class="analysis-line"><span class="analysis-label">能力表现</span><p>{{ summary.weakest.name }}平均得分率 <b>{{ summary.weakest.rate.toFixed(1) }}%</b>，在三个维度中较低，建议重点关注。</p></div>
              <div class="analysis-line"><span class="analysis-label">重点问题</span><p v-if="summary.totalHits">{{ summary.frequent.name }}命中 <b>{{ summary.frequent.count }}次</b>，占比 {{ percentage(summary.frequent.count, summary.totalHits) }}%；{{ summary.largestDeduction.name }}累计扣分最多。</p><p v-else>当前区间暂无评分项扣分记录。</p></div>
              <div class="analysis-line is-recommend"><span class="analysis-label">改进建议</span><p v-if="topItemNames">优先抽查<b>{{ topItemNames }}</b>，再针对{{ summary.weakest.name }}开展专项复核。</p><p v-else>本期未发现扣分，建议继续抽样复核，关注评分结果的一致性。</p></div>
            </div>
            <div class="risk-pills"><span class="risk-pill is-normal">正常 <b>{{ summary.risks.normal }}条</b> · {{ percentage(summary.risks.normal, summary.count) }}%</span><span class="risk-pill is-general">一般问题 <b>{{ summary.risks.general }}条</b> · {{ percentage(summary.risks.general, summary.count) }}%</span><span class="risk-pill is-severe">严重问题 <b>{{ summary.risks.severe }}条</b> · {{ percentage(summary.risks.severe, summary.count) }}%</span></div>
          </template>
          <p v-else class="chart-empty">当前时间段暂无数据，请调整统计区间。</p>
        </article>

      <div class="stats-charts">
      <article class="stats-chart">
        <div class="line-head">
          <h2>风险次数统计</h2>
          <div class="line-head-right">
            <div class="line-legend">
              <button
                v-for="item in riskSeries"
                :key="item.key"
                type="button"
                :class="{ 'is-off': !seriesVisible(item.key) }"
                :aria-pressed="seriesVisible(item.key)"
                @click="toggleSeries(item.key)"
              >
                <i
                  class="line-legend-marker"
                  :class="`is-${item.key}`"
                  :style="{ '--marker-color': seriesVisible(item.key) ? item.color : '#d1d5db' }"
                ></i>{{ item.name }}
              </button>
            </div>
          </div>
        </div>
        <div v-if="lineModel" class="line-chart">
          <svg
            :viewBox="`0 0 ${lineModel.width} ${lineModel.height}`"
            role="img"
            :aria-label="`每日一般问题和严重问题次数，${periodLabel}`"
            @mousemove="onLineMove"
            @mouseleave="hoverIndex = -1"
          >
            <line
              v-for="tick in lineModel.yTicks"
              :key="tick"
              :x1="lineModel.pad.left"
              :x2="lineModel.width - lineModel.pad.right"
              :y1="lineModel.yAt(tick)"
              :y2="lineModel.yAt(tick)"
              class="line-grid"
            />
            <text
              v-for="tick in lineModel.yTicks"
              :key="`y-${tick}`"
              :x="lineModel.pad.left - 8"
              :y="lineModel.yAt(tick) + 4"
              class="line-label"
              text-anchor="end"
            >{{ tick }}</text>
            <path
              v-for="item in lineModel.series"
              v-show="seriesVisible(item.key)"
              :key="item.key"
              :d="item.line"
              class="line-stroke"
              :stroke="item.color"
            />
            <line
              v-if="hoverPoint"
              :x1="hoverPoint.x"
              :x2="hoverPoint.x"
              :y1="lineModel.pad.top"
              :y2="lineModel.baseline"
              class="line-guide"
            />
            <template v-for="(point, index) in lineModel.points" :key="point.date">
              <template v-for="item in lineModel.series" :key="`${point.date}-${item.key}`">
                <circle
                  v-if="item.key === 'general'"
                  v-show="seriesVisible(item.key)"
                  :cx="point.x"
                  :cy="point[`${item.key}Y`]"
                  :r="index === hoverIndex ? 4.5 : 2.5"
                  class="line-dot"
                  :fill="item.color"
                />
                <g v-else v-show="seriesVisible(item.key)" class="line-cross" :stroke="item.color">
                  <line :x1="point.x - (index === hoverIndex ? 4.5 : 3)" :y1="point[`${item.key}Y`] - (index === hoverIndex ? 4.5 : 3)" :x2="point.x + (index === hoverIndex ? 4.5 : 3)" :y2="point[`${item.key}Y`] + (index === hoverIndex ? 4.5 : 3)" />
                  <line :x1="point.x + (index === hoverIndex ? 4.5 : 3)" :y1="point[`${item.key}Y`] - (index === hoverIndex ? 4.5 : 3)" :x2="point.x - (index === hoverIndex ? 4.5 : 3)" :y2="point[`${item.key}Y`] + (index === hoverIndex ? 4.5 : 3)" />
                </g>
              </template>
            </template>
            <text
              v-for="point in lineModel.xLabels"
              :key="`x-${point.date}`"
              :x="point.x"
              :y="lineModel.height - 8"
              class="line-label"
              text-anchor="middle"
            >{{ point.axisLabel }}</text>
          </svg>
          <div v-if="hoverPoint" class="line-tip" :class="`is-${tipAlign}`" :style="{ left: `${(hoverPoint.x / lineModel.width) * 100}%` }">
            <strong>{{ hoverPoint.date }}</strong>
            <span v-if="seriesVisible('general')"><i :style="{ background: riskSeries[0].color }"></i>一般问题 {{ hoverPoint.general }}条</span>
            <span v-if="seriesVisible('severe')"><i :style="{ background: riskSeries[1].color }"></i>严重问题 {{ hoverPoint.severe }}条</span>
            <span>质检 {{ hoverPoint.total }}条</span>
          </div>
        </div>
        <p v-else class="chart-empty">该时间段暂无质检记录</p>
      </article>


      <article class="stats-chart rules-chart">
        <h2>扣分规则统计</h2>
        <div class="rose-layout">
          <div ref="rosePlot" class="rose-plot">
            <div v-if="deductionCount" class="pie-chart">
              <svg :viewBox="'0 0 ' + pieModel.board.width + ' ' + pieModel.board.height" role="img" :aria-label="'扣分规则玫瑰图，' + periodLabel">
                <path v-for="group in pieModel.groups" :key="group.name" class="rose-group" :d="group.d" :fill="group.color" />
                <path v-for="slice in pieModel.petals" :key="slice.key" :d="slice.d" :fill="slice.color"><title>{{ slice.module }} / {{ slice.name }}：{{ slice.count }}次</title></path>
                <g v-for="item in pieModel.callouts" :key="item.key" class="rose-callout">
                  <polyline :points="item.points" fill="none" :stroke="item.color" />
                  <circle :cx="item.rimX" :cy="item.rimY" r="2.4" :fill="item.color" />
                  <text :x="item.textX" :y="item.y - 7" :text-anchor="item.anchor" class="rose-label">{{ item.name }}</text>
                  <text :x="item.textX" :y="item.y + 12" :text-anchor="item.anchor" class="rose-label-meta">{{ item.count }}次 {{ item.percent }}%</text>
                </g>
              </svg>
            </div>
            <p v-else class="chart-empty">该时间段暂无扣分</p>
          </div>
          <div class="rules-tree-panel">
            <div class="rules-tree-head"><strong>三级规则目录</strong><span>点击细则查看完整条文</span></div>
            <div class="rules-tree-scroll">
              <div v-for="group in ruleTree" :key="group.name" class="rule-group">
                <button type="button" class="rule-group-button" :aria-expanded="openGroups.has(group.name)" @click="toggleGroup(group.name)"><i class="rule-caret" :class="{ open: openGroups.has(group.name) }"></i><i class="rule-dot" :style="{ background: modules.find((item) => item.name === group.name)?.color }"></i><b>{{ group.name }}</b><small>{{ group.count }}次</small></button>
                <div v-if="openGroups.has(group.name)" class="rule-items">
                  <div v-for="item in group.items" :key="item.id">
                    <button type="button" class="rule-item-button" :class="{ selected: selectedItem === item.id }" :aria-expanded="openItems.has(item.id)" @click="toggleItem(item.id)"><i class="rule-caret" :class="{ open: openItems.has(item.id) }"></i><span>{{ item.name }}</span><small>{{ item.count }}次</small></button>
                    <div v-if="openItems.has(item.id)" class="rule-leaves">
                      <button v-for="rule in item.rules" :key="rule.id" type="button" class="rule-leaf" :title="rule.text" @click="showRuleDetail(group, item, rule)"><span>{{ shortRule(rule.text) }}</span><small>{{ rule.score === null ? '—' : rule.score + '分' }}</small></button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </article>
    </div>

      </div>

    <div class="stats-panel">
      <div class="details-head"><div class="details-title"><h3>风险等级与命中规则明细</h3><span class="details-count">{{ visibleRows.length }}条问题录音</span><span v-if="selectedItem" class="selected-rule">规则：{{ selectedItemName }}</span></div><div class="details-actions"><button v-if="selectedItem" type="button" @click="clearItem">清除规则筛选</button><button type="button" :aria-expanded="expandedDetails" @click="expandedDetails = !expandedDetails">{{ expandedDetails ? '收起明细' : '展开查看' }}</button></div></div>
      <el-table
        :data="pageRows"
        :height="expandedDetails ? 480 : 210"
        class="stats-table"
        :header-cell-style="{ color: '#6b7280', fontWeight: '600', background: '#f3f4f6' }"
      >
        <el-table-column label="序号" width="64" align="center">
          <template #default="{ $index }">{{ (page - 1) * pageSize + $index + 1 }}</template>
        </el-table-column>
        <el-table-column prop="name" label="文件名称" width="210" align="center" show-overflow-tooltip />
        <el-table-column prop="recordedAt" label="时间" width="176" align="center" />
        <el-table-column label="风险等级" width="128" align="center">
          <template #default="{ row }"><span class="stat-risk" :class="row.risk">{{ row.risk }}</span></template>
        </el-table-column>
        <el-table-column label="命中规则" min-width="360" align="center">
          <template #default="{ row }">
            <div class="hit-tags">
              <button v-for="hit in row.hits" :key="hit.id" type="button" class="hit-tag" :class="{ active: selectedItem === hit.id }" @click="selectItem(hit.id)">{{ hit.name }}</button>
            </div>
          </template>
        </el-table-column>
        <template #empty>该时间段暂无问题录音</template>
      </el-table>
      <div class="stats-pager"><span class="pager-caption">共 {{ visibleRows.length }}条 · 一条记录可命中多个评分项</span>
        <el-config-provider :locale="pagerLocale">
          <el-pagination
            v-model:current-page="page"
            v-model:page-size="pageSize"
            :total="visibleRows.length"
            :page-sizes="[10, 20, 50]"
            :pager-count="5"
            layout="prev, pager, next, sizes, jumper"
            background
          />
        </el-config-provider>
      </div>
    </div>
    </div>
    <el-dialog v-model="detailOpen" title="扣分规则细则" width="min(560px, calc(100vw - 32px))" append-to-body>
      <template v-if="activeDetail"><p class="rule-detail-path">{{ activeDetail.group }} / {{ activeDetail.item }} / 三级细则</p><p class="rule-detail-text">{{ activeDetail.text }}</p><p class="rule-detail-score">{{ activeDetail.score === null ? '此条暂无标准分值' : '标准扣分：' + activeDetail.score + '分' }}</p></template>
      <template #footer><el-button type="primary" @click="detailOpen = false">关闭</el-button></template>
    </el-dialog>
  </section>
</template>

<style scoped>
.stats-page {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: 100%;
  height: calc(100vh - 136px);
  margin-bottom: -16px;
  min-height: 0;
  overflow: auto;
}

.stats-filter,
.stats-chart,
.stats-panel {
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  background: #fff;
}

.stats-filter {
  padding: 14px 16px;
  overflow-x: auto;
}

.stats-form {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  width: max-content;
  min-width: 100%;
  margin: 0;
  white-space: nowrap;
}

.stats-form :deep(.el-form-item) {
  flex: none;
  margin-right: 12px;
  margin-bottom: 0;
}

.stats-form :deep(.el-form-item__content) {
  flex: none;
  flex-wrap: nowrap;
  min-width: max-content;
}

.stats-form :deep(.el-form-item:last-child) {
  margin-right: 0;
  margin-left: auto;
}

.stats-form :deep(.el-form-item__label) {
  padding-right: 8px;
  color: #4b5563;
}

.stats-form :deep(.el-date-editor--daterange) {
  width: 260px;
  min-width: 260px;
  flex: none;
}

.stats-shortcuts :deep(.el-form-item__content) {
  display: flex;
  gap: 8px;
}

.stat-chip {
  margin-left: 0;
  padding: 0 12px;
  color: #4b5563;
  background: #fff;
  border: 1px solid #dcdfe6;
}

.stats-shortcuts :deep(.el-button + .el-button) {
  margin-left: 0;
}

.stat-chip:hover,
.stat-chip:focus {
  color: #2f7cf6;
  background: #fff;
  border-color: #b9d6fb;
}

.stat-chip.is-active,
.stat-chip.is-active:hover,
.stat-chip.is-active:focus {
  color: #2f7cf6;
  background: #eef5ff;
  border-color: #b9d6fb;
}

.stat-query,
.stat-reset,
.stat-chip {
  flex: none;
  height: 32px;
  padding: 0 18px;
  border-radius: 4px;
  font-weight: 500;
  white-space: nowrap;
}

.stat-query {
  color: #fff;
  background: #6eb0f5;
  border: 1px solid #6eb0f5;
}

.stat-query:hover,
.stat-query:focus {
  color: #fff;
  background: #8bc2f8;
  border-color: #8bc2f8;
}

.stat-reset {
  margin-left: 8px;
  color: #606266;
  background: #fff;
  border: 1px solid #dcdfe6;
}

.stat-reset:hover,
.stat-reset:focus {
  color: #409eff;
  background: #fff;
  border-color: #c6e2ff;
}

.stats-result {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
  padding: 16px;
  border: 1px solid #e5e7eb;
  border-radius: 8px 8px 0 0;
  background: #fff;
}

.stats-result-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.stats-result-head h2 {
  margin: 0;
  color: #1f2937;
  font-size: 22px;
  font-weight: 700;
}

.stats-period {
  margin: 0;
  padding: 4px 10px;
  border: 1px solid #b9d6fb;
  border-radius: 4px;
  background: #eef5ff;
  color: #2f7cf6;
  font-size: 13px;
  font-weight: 700;
  line-height: 20px;
}

.stats-charts {
  display: grid;
  grid-template-columns: 1.15fr 1fr;
  gap: 12px;
}

.stats-chart,
.stats-panel {
  padding: 16px;
}

.stats-chart h2 {
  margin: 0;
  color: #1f2937;
  font-size: 15px;
  font-weight: 700;
}

.chart-caption {
  margin: 6px 0 0;
  color: #98a2b3;
  font-size: 12px;
}

.chart-empty {
  margin: 48px 0;
  color: #98a2b3;
  text-align: center;
  font-size: 13px;
}

.line-chart {
  position: relative;
  margin-top: 8px;
  padding: 0;
  border: 0;
  background: transparent;
}

.line-chart svg {
  display: block;
  width: 100%;
  height: auto;
}

.line-grid {
  stroke: #edf0f4;
  stroke-width: 1;
}

.line-label {
  fill: #a3acb9;
  font-size: 10px;
}

.line-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 6px;
}

.line-head h2 { margin: 0; color: #1e2c43; font-size: 15px; font-weight: 700; }
.line-head-right { display: flex; align-items: center; }

.line-legend button,
.line-tip span {
  display: flex;
  align-items: center;
  gap: 6px;
}

.line-legend button {
  padding: 0;
  color: #4b5563;
  background: transparent;
  border: 0;
  font-size: 12px;
  cursor: pointer;
}

.line-legend button.is-off {
  color: #c5cad3;
}

.line-legend {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  color: #4b5563;
  font-size: 12px;
  white-space: nowrap;
}

.line-legend i,
.line-tip i {
  width: 12px;
  height: 2px;
  border-radius: 2px;
}

.line-legend button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
}

.line-legend button:hover {
  color: #2f7cf6;
}

.line-legend .line-legend-marker {
  position: relative;
  display: inline-block;
  width: 9px;
  height: 9px;
  flex: 0 0 9px;
  border-radius: 50%;
  background: var(--marker-color);
}

.line-legend .line-legend-marker.is-severe {
  width: 16px;
  height: 12px;
  flex-basis: 16px;
  border-radius: 0;
  background: linear-gradient(var(--marker-color), var(--marker-color)) center / 16px 2px no-repeat;
}

.line-legend .line-legend-marker.is-general {
  width: 16px;
  height: 12px;
  flex-basis: 16px;
  border-radius: 0;
  background: linear-gradient(var(--marker-color), var(--marker-color)) center / 16px 2px no-repeat;
}

.line-legend .line-legend-marker.is-general::before {
  content: '';
  position: absolute;
  top: 3px;
  left: 5px;
  width: 6px;
  height: 6px;
  border: 0;
  border-radius: 50%;
  background: var(--marker-color);
}

.line-legend .line-legend-marker.is-severe::before,
.line-legend .line-legend-marker.is-severe::after {
  content: '';
  position: absolute;
  top: 5px;
  left: 2px;
  width: 12px;
  height: 2px;
  border-radius: 2px;
  background: var(--marker-color);
}

.line-legend .line-legend-marker.is-severe::before { transform: rotate(45deg); }
.line-legend .line-legend-marker.is-severe::after { transform: rotate(-45deg); }

.line-stroke {
  fill: none;
  stroke-width: 2;
  stroke-linejoin: round;
  stroke-linecap: round;
}

.line-guide {
  stroke: #cbd8e9;
  stroke-width: 1;
  stroke-dasharray: 3 3;
}

.line-dot {
  stroke: #fff;
  stroke-width: 2;
}

.line-cross line {
  stroke-width: 2;
  stroke-linecap: round;
}

.line-tip {
  position: absolute;
  top: 12px;
  display: grid;
  gap: 2px;
  min-width: 132px;
  padding: 8px 10px;
  border: 1px solid #e5e7eb;
  border-radius: 5px;
  background: #fff;
  box-shadow: 0 4px 12px rgba(31, 41, 55, .08);
  pointer-events: none;
}

.line-tip.is-center { transform: translateX(-50%); }
.line-tip.is-start { transform: translateX(0); }
.line-tip.is-end { transform: translateX(-100%); }

.line-tip strong {
  color: #1f2937;
  font-size: 12px;
}

.line-tip span {
  color: #6b7280;
  font-size: 12px;
}

.pie-chart {
  display: grid;
  justify-items: center;
  gap: 12px;
  margin-top: 8px;
}

.pie-chart svg {
  width: 100%;
  height: auto;
}

.rose-label {
  fill: #1f2937;
  font-size: 13px;
  font-weight: 700;
}

.rose-label-meta {
  fill: #6b7280;
  font-size: 12px;
}

.rose-callout {
  cursor: pointer;
}

.rose-callout polyline {
  fill: none;
  stroke-width: 1;
}

.rose-callout.is-active polyline:not(.rose-hit) {
  stroke-width: 2;
}

.rose-callout .rose-hit {
  stroke: transparent;
  stroke-width: 14;
}

.pie-chart path {
  stroke: #fff;
  stroke-width: 1.5;
}

.rose-group {
  opacity: 0.18;
  stroke: none;
}

.stats-panel {
  overflow-x: auto;
}

.stats-table {
  width: 100%;
}

.stats-table :deep(.el-table__header-wrapper),
.stats-table :deep(th.el-table__cell) {
  background: #f3f4f6;
}

.stats-table :deep(th.el-table__cell) {
  height: 44px;
  border-bottom: 1px solid #e5e7eb;
  font-size: 15px;
}

.stats-table :deep(td.el-table__cell) {
  height: auto;
  padding-top: 10px;
  padding-bottom: 10px;
  color: #374151;
  border-bottom: 1px solid #f3f4f6;
  font-size: 13px;
}

.hit-tags {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
}

.hit-tag {
  padding: 2px 6px;
  border-radius: 4px;
  background: #f3f4f6;
  color: #4b5563;
  font-size: 12px;
  line-height: 18px;
}

.stats-table :deep(.el-table__inner-wrapper::before) {
  display: none;
}

.stats-table :deep(.el-table__body tr:hover > td.el-table__cell) {
  background: #f5f9ff;
}

.stat-risk {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 8px;
  border-radius: 4px;
  font-size: 12px;
  line-height: 1;
}

.stat-risk.正常 {
  color: #3a9b5c;
  background: #eef8f1;
}

.stat-risk.一般问题 {
  color: #2f7cf6;
  background: #eef5ff;
}

.stat-risk.严重问题 {
  color: #e11d48;
  background: #fff1f3;
}

.stats-pager {
  display: flex;
  justify-content: center;
  padding: 12px 0 4px;
}

.stats-pager :deep(.el-pagination) {
  --el-pagination-button-bg-color: #fff;
  --el-pagination-button-width: 32px;
  --el-pagination-button-height: 32px;
  --el-pagination-border-radius: 4px;
  --el-pagination-font-size: 14px;
  font-weight: 400;
  color: #606266;
}

.stats-pager :deep(.el-pagination.is-background .btn-prev),
.stats-pager :deep(.el-pagination.is-background .btn-next),
.stats-pager :deep(.el-pagination.is-background .el-pager li) {
  min-width: 32px;
  height: 32px;
  margin: 0 4px;
  background: #fff;
  border: 1px solid #dcdfe6;
  border-radius: 4px;
  color: #606266;
  font-weight: 400;
}

.stats-pager :deep(.el-pagination.is-background .btn-prev:disabled),
.stats-pager :deep(.el-pagination.is-background .btn-next:disabled) {
  background: #fff;
  color: #c0c4cc;
}

.stats-pager :deep(.el-pagination.is-background .btn-prev:hover:not(:disabled)),
.stats-pager :deep(.el-pagination.is-background .btn-next:hover:not(:disabled)),
.stats-pager :deep(.el-pagination.is-background .el-pager li:hover) {
  color: #409eff;
  border-color: #c6e2ff;
}

.stats-pager :deep(.el-pagination.is-background .el-pager li.is-active) {
  background: #409eff;
  border-color: #409eff;
  color: #fff;
}

.stats-pager :deep(.el-pagination__sizes) {
  margin-left: 8px;
}

.stats-pager :deep(.el-pagination__sizes .el-select) {
  width: 112px;
}

.stats-pager :deep(.el-pagination__jump) {
  margin-left: 8px;
  color: #606266;
}

@media (max-width: 760px) {
  .stats-page {
    height: auto;
    min-height: calc(100vh - 124px);
    margin-bottom: -12px;
  }

  .stats-charts {
    grid-template-columns: 1fr;
  }

  .line-head {
    align-items: flex-start;
  }

  .line-head-right {
    justify-items: end;
  }
}

/* The approved overview uses a compact first row and aligned chart columns. */
.stats-filter{flex:none}
.stats-result{flex:none;gap:14px;padding:0;border:0;background:transparent}
.stats-result-head{padding:4px 1px 0}
.stats-result-head h2{font-size:21px}
.stats-period{font-weight:500}
.stats-dashboard{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:auto 380px;gap:14px;align-items:stretch}
.stats-charts{display:contents}
.stats-card,.stats-dashboard .stats-chart{min-width:0;min-height:0;padding:18px 20px;border:1px solid #e2e7ef;border-radius:10px;background:#fff}
.stats-dashboard .stats-chart{display:flex;flex-direction:column;height:100%}
.card-title{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}
.card-title h3{margin:0;color:#253247;font-size:17px;font-weight:700}
.card-meta{color:#7d899c;font-size:13px}
.score-top{display:grid;grid-template-columns:170px 1fr;align-items:center;gap:16px;padding-bottom:14px;border-bottom:1px solid #edf0f5}
.score-label{color:#6a778b;font-size:14px}
.score-number{display:flex;align-items:baseline;gap:5px;line-height:1.1;margin:5px 0 7px;color:#327dff}
.score-number strong{font-size:44px;font-weight:750;letter-spacing:-1.8px;font-variant-numeric:tabular-nums}
.score-number>span{color:#929eb0;font-size:15px}
.score-small-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 16px}
.mini-stat{display:flex;align-items:center;justify-content:space-between;gap:6px;color:#7a8799;font-size:13px}
.mini-stat b{font-size:19px;color:#344157;font-weight:650;font-variant-numeric:tabular-nums}
.mini-stat small{font-size:12px;font-weight:400;color:#8d99aa}
.score-subhead{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:13px 0 9px}
.score-subhead>span{font-size:14px;font-weight:600}
.score-tabs{display:flex;gap:3px;padding:2px;border-radius:5px;background:#f2f5fa}
.score-tabs button{padding:3px 7px;border:0;border-radius:4px;color:#8a95a6;background:transparent;font-size:12px;white-space:nowrap}
.score-tabs button.active{color:#326ec2;background:#fff;box-shadow:0 1px 4px #d8e1ee}
.ability-row{display:grid;grid-template-columns:70px minmax(40px,1fr) 88px;align-items:center;gap:12px;margin-top:10px;font-size:14px}
.ability-track{height:7px;border-radius:8px;background:#edf1f6;overflow:hidden}
.ability-track i{display:block;height:100%;border-radius:8px}
.ability-value{text-align:right;white-space:nowrap;font-size:13px;font-variant-numeric:tabular-nums}
.ability-value small{color:#8794a6}
.score-distribution{height:94px;display:flex;align-items:flex-end;gap:18px;padding:7px 15px 18px}
.distribution-column{position:relative;flex:1;min-height:1px;border-radius:4px 4px 0 0;background:#75aaff}
.distribution-column b{position:absolute;top:-20px;width:100%;text-align:center;color:#6e8098;font-size:12px;font-weight:500}
.distribution-column>span{position:absolute;bottom:-21px;left:-25%;width:150%;text-align:center;color:#9aa6b7;white-space:nowrap;font-size:12px}
.analysis-card{align-self:stretch;display:flex;flex-direction:column;background:linear-gradient(115deg,#fff 50%,#f9fbff)}
.analysis-card .card-title{margin-bottom:16px}
.analysis-heading{display:flex;align-items:center;gap:8px}
.analysis-heading svg{width:19px;height:19px;fill:none;stroke:#327dff;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.analysis-lines{display:flex;flex:1;flex-direction:column;gap:12px;justify-content:space-between}
.analysis-line{display:grid;grid-template-columns:68px minmax(0,1fr);gap:10px;align-items:start}
.analysis-label{margin-top:1px;padding:3px 4px;border-radius:4px;background:#f0f4fa;color:#64748a;text-align:center;font-size:12px;white-space:nowrap}
.analysis-line p{margin:0;color:#59677c;font-size:14px;line-height:1.8}
.analysis-line b{color:#304059;font-weight:650}
.analysis-line.is-recommend{margin-top:2px;padding-top:16px;border-top:1px dashed #e0e6ef}
.analysis-line.is-recommend .analysis-label{color:#256bd5;background:#eaf2ff}
.risk-pills{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-top:16px}
.risk-pill{padding:3px 9px;border-radius:4px;white-space:nowrap;font-size:12px}
.risk-pill b{font-size:14px;margin-left:2px}
.risk-pill.is-normal{color:#168970;background:#eaf7f2}.risk-pill.is-general{color:#a8761d;background:#fff6e5}.risk-pill.is-severe{color:#d64567;background:#fff0f4}
.stats-dashboard .stats-chart h2,.line-head h2{font-size:17px}
.line-legend{flex-direction:row;align-items:center;gap:14px}
.line-chart{flex:1;min-height:0;margin-top:14px;display:flex;align-items:center}
.line-chart svg{height:100%;min-height:0}
.line-label{font-size:12px}
.rose-layout{display:grid;grid-template-columns:minmax(0,3fr) minmax(180px,2fr);gap:12px;flex:1;min-height:0;margin-top:12px}
.rose-plot{display:flex;align-items:center;min-width:0;min-height:0}
.pie-chart{display:block;width:100%;margin:0}
.pie-chart svg{display:block;width:100%;height:272px;overflow:visible}
.rose-callout{cursor:default;pointer-events:none}
.rose-label{fill:#253247;font-size:14px;font-weight:650}
.rose-label-meta{fill:#7d899c;font-size:13px}
.rose-callout polyline{stroke-width:1.2}
.rules-tree-panel{display:flex;flex-direction:column;min-width:0;min-height:0;padding-left:12px;border-left:1px solid #edf0f6}
.rules-tree-head{display:flex;align-items:center;justify-content:space-between;gap:5px;margin-bottom:7px;font-size:13px}
.rules-tree-head strong{font-weight:600;white-space:nowrap}
.rules-tree-head>span{font-size:12px;color:#8794a7}
.rules-tree-scroll{flex:1;min-height:0;overflow:auto;padding-right:3px;scrollbar-width:thin;scrollbar-color:#ccd5e2 transparent}
.rule-group{margin-bottom:5px}
.rule-group-button,.rule-item-button{display:flex;align-items:center;gap:6px;width:100%;min-width:0;padding:5px 4px;border:0;border-radius:4px;background:transparent;text-align:left;font-size:13px}
.rule-group-button:hover,.rule-item-button:hover{background:#f2f6fc}
.rule-group-button b{flex:1;font-weight:600}.rule-group-button small{color:#8b98ab;font-size:12px}
.rule-caret{display:inline-block;flex:0 0 auto;width:6px;height:6px;margin-right:3px;border-right:1.5px solid #96a1b2;border-bottom:1.5px solid #96a1b2;transform:rotate(-45deg)}
.rule-caret.open{transform:rotate(45deg);margin-top:-3px}
.rule-dot{display:inline-block;flex:0 0 auto;width:7px;height:7px;border-radius:2px}
.rule-items{margin-left:12px;padding-left:7px;border-left:1px solid #e8edf5}
.rule-item-button{color:#607087}
.rule-item-button>span{flex:1;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.rule-item-button small{color:#94a0b1;font-size:12px}.rule-item-button.selected{color:#286dd8;background:#eaf2ff}
.rule-leaves{margin-left:12px;padding-left:8px;border-left:1px dashed #dce4ef}
.rule-leaf{display:flex;gap:5px;width:100%;padding:5px 2px;border:0;color:#7e8a9d;background:transparent;text-align:left;font-size:12px}
.rule-leaf>span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rule-leaf small{color:#b17a31;font-size:12px;white-space:nowrap}.rule-leaf:hover>span{color:#286dd8;text-decoration:underline}
.stats-panel{flex:none;padding:14px 18px 9px;border-color:#e2e7ef;border-radius:10px}
.details-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px}
.details-title{display:flex;align-items:center;flex-wrap:wrap;gap:9px}
.details-title h3{margin:0;font-size:16px}.details-count{padding:1px 7px;border-radius:4px;background:#f1f4f9;color:#8b97a8;font-size:12px}
.selected-rule{padding:2px 7px;border-radius:4px;background:#eef5ff;color:#3377dc;font-size:12px}
.details-actions{display:flex;align-items:center;gap:9px;flex-shrink:0}.details-actions button{padding:4px;border:0;color:#6d82a3;background:transparent;font-size:12px}.details-actions button:hover{color:#327dff}
.stats-table :deep(th.el-table__cell){height:36px;font-size:14px}.stats-table :deep(td.el-table__cell){padding-top:7px;padding-bottom:7px;font-size:14px}
.hit-tags{gap:4px}.hit-tag{border:0;padding:2px 5px;font-size:12px;line-height:18px}.hit-tag.active{color:#2d6fd4;background:#eaf2ff}
.stats-pager{align-items:center;justify-content:space-between;gap:12px;padding-top:9px;flex-wrap:wrap}
.pager-caption{color:#9aa5b5;font-size:12px}
.rule-detail-path{margin:0 0 16px;color:#8795a9;font-size:13px}
.rule-detail-text{margin:12px 0;color:#344157;font-size:15px;line-height:1.9;white-space:pre-line}
.rule-detail-score{margin:18px 0 0;color:#bc7932;font-size:13px}
button:focus-visible{outline:3px solid #aacaff;outline-offset:2px}
@media(min-width:1750px){.stats-card,.stats-dashboard .stats-chart{padding:19px 22px}.score-top{grid-template-columns:200px 1fr}.score-number strong{font-size:48px}.analysis-line p{font-size:15px}}
@media(max-width:1200px){.stats-card,.stats-dashboard .stats-chart{padding:15px}.score-top{grid-template-columns:136px 1fr;gap:9px}.score-number strong{font-size:38px}.score-small-grid{gap:8px}.mini-stat{font-size:12px}.mini-stat b{font-size:17px}.analysis-line{grid-template-columns:60px minmax(0,1fr);gap:7px}.analysis-line p{font-size:13px}.ability-row{grid-template-columns:58px minmax(0,1fr) 76px;gap:7px;font-size:12px}.rules-tree-panel{padding-left:8px}.rules-tree-head>span{display:none}.line-legend{gap:7px}}
@media(max-width:1150px){.stats-dashboard{grid-template-columns:1fr;grid-template-rows:none;grid-auto-rows:auto}.stats-dashboard .stats-chart{min-height:340px}.line-chart{height:250px;flex:none}.rose-layout{min-height:260px}.rules-tree-scroll{max-height:260px}.score-top{grid-template-columns:180px 1fr}.score-small-grid{grid-template-columns:repeat(4,minmax(0,1fr))}.mini-stat{flex-direction:column;gap:1px}.analysis-line p{font-size:14px}}
@media(max-width:760px){.stats-result-head{align-items:flex-start;flex-direction:column}.stats-result-head h2{font-size:18px}.stats-card,.stats-dashboard .stats-chart{padding:13px}.score-top{grid-template-columns:130px 1fr}.score-small-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.mini-stat{flex-direction:row}.score-number strong{font-size:35px}.score-label{font-size:12px}.card-title h3,.stats-dashboard .stats-chart h2{font-size:15px}.analysis-line{grid-template-columns:58px minmax(0,1fr)}.analysis-line p{font-size:13px}.rose-layout{grid-template-columns:1fr}.rules-tree-panel{border-left:0;border-top:1px solid #edf0f6;padding:12px 0 0}.rules-tree-scroll{height:190px;max-height:190px;flex:none}.rules-tree-head>span{display:inline}.details-head{align-items:flex-start}.details-actions{flex-direction:column;gap:3px}.details-title h3{font-size:14px}.stats-pager{align-items:flex-start;flex-direction:column}.line-head{flex-wrap:wrap}.line-chart{height:215px}.stats-period{font-size:12px}}

</style>
