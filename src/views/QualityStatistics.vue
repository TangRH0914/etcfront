<script setup>
import { computed, ref } from 'vue'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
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
const activeCallout = ref('')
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

function staggerElbows(callouts, cx, radius) {
  const steps = [18, 42, 28, 50]
  const sides = { left: [], right: [] }
  callouts.forEach((item) => {
    if (item.ruleId) sides[item.side].push(item)
  })
  Object.values(sides).forEach((list) => {
    if (list.length < 2) return
    list.sort((left, right) => left.y - right.y)
    list.forEach((item, index) => {
      const outward = steps[index % steps.length]
      item.sideX = item.side === 'right' ? cx + radius + outward : cx - radius - outward
    })
  })
}

function spreadCallouts(callouts, height, expanded) {
  const top = 24
  const bottom = height - 26
  const gap = 40
  const sides = { left: [], right: [] }
  callouts.forEach((item) => sides[item.side].push(item))
  Object.values(sides).forEach((list) => {
    list.sort((left, right) => left.y - right.y)
    if (!list.length) return
    if (expanded && list.length > 2) {
      const step = (bottom - top) / (list.length - 1)
      list.forEach((item, index) => { item.y = top + index * step })
      return
    }
    list.forEach((item, index) => {
      if (index > 0 && item.y < list[index - 1].y + gap) item.y = list[index - 1].y + gap
    })
    const overflow = list[list.length - 1].y - bottom
    if (overflow > 0) list.forEach((item) => { item.y -= overflow })
    const room = bottom - list[list.length - 1].y
    const underflow = top - list[0].y
    if (underflow > 0 && room > 0) list.forEach((item) => { item.y += Math.min(underflow, room) })
    if (list[0].y < top || list[list.length - 1].y > bottom) {
      const step = list.length > 1 ? (bottom - top) / (list.length - 1) : 0
      list.forEach((item, index) => { item.y = top + index * step })
    }
  })
}

const pieModel = computed(() => {
  const slots = modules.value.flatMap((module) => module.items
    .filter((item) => item.count)
    .map((item) => ({ ...item, module: module.name, moduleColor: module.color, moduleCount: module.count })))
  const openName = activeCallout.value
  const radius = 108
  const board = {
    width: 560,
    height: 250,
    radius,
  }
  board.cx = board.width / 2
  board.cy = board.height / 2
  if (!slots.length) return { board, groups: [], petals: [], callouts: [] }
  const maxCount = Math.max(...slots.map((item) => item.count))
  const { cx, cy } = board
  const sweep = (Math.PI * 2) / slots.length
  let angle = -Math.PI / 2
  const groups = []
  const petals = []
  slots.forEach((item) => {
    const start = angle
    const end = angle + sweep
    const current = groups[groups.length - 1]
    if (!current || current.name !== item.module) {
      groups.push({
        name: item.module,
        color: item.moduleColor,
        count: item.moduleCount,
        start,
        end,
      })
    } else {
      current.end = end
    }
    const petalRadius = Math.max(12, (item.count / maxCount) * radius)
    const mid = (start + end) / 2
    petals.push({
      key: item.id,
      name: item.name,
      module: item.module,
      color: item.color,
      count: item.count,
      petalRadius,
      mid,
      d: pieSlice(cx, cy, petalRadius, start, end),
    })
    angle = end
  })
  const percentOf = (count) => (deductionCount.value ? Math.round((count / deductionCount.value) * 100) : 0)
  const toCallout = ({ name, module, color, count, mid, reach, ruleId = '' }) => {
    const cos = Math.cos(mid)
    const sin = Math.sin(mid)
    const side = cos >= 0 ? 'right' : 'left'
    return {
      key: `${module}-${name}`,
      name,
      module,
      color,
      count,
      percent: percentOf(count),
      ruleId,
      side,
      anchor: side === 'right' ? 'start' : 'end',
      y: cy + sin * (radius + 16),
      rimX: cx + cos * reach,
      rimY: cy + sin * reach,
      jointX: cx + cos * (radius + 16),
      jointY: cy + sin * (radius + 16),
      sideX: side === 'right' ? cx + radius + 24 : cx - radius - 24,
    }
  }
  const callouts = [
    ...groups
      .filter((group) => group.name !== openName)
      .map((group) => toCallout({
        name: group.name,
        module: group.name,
        color: group.color,
        count: group.count,
        mid: (group.start + group.end) / 2,
        reach: radius,
      })),
    ...petals
      .filter((petal) => petal.module === openName)
      .map((petal) => toCallout({
        name: petal.name,
        module: petal.module,
        color: petal.color,
        count: petal.count,
        mid: petal.mid,
        reach: petal.petalRadius,
        ruleId: petal.key,
      })),
  ]
  spreadCallouts(callouts, board.height, Boolean(openName))
  staggerElbows(callouts, cx, radius)
  callouts.forEach((item) => {
    const endX = item.side === 'right' ? item.sideX + 12 : item.sideX - 12
    item.textX = item.side === 'right' ? endX + 6 : endX - 6
    item.points = `${item.rimX},${item.rimY} ${item.jointX},${item.jointY} ${item.sideX},${item.jointY} ${item.sideX},${item.y} ${endX},${item.y}`
  })
  groups.forEach((group) => {
    group.d = pieSlice(cx, cy, radius, group.start, group.end)
  })
  return { board, groups, petals, callouts }
})

const riskRank = { 严重问题: 0, 一般问题: 1, 正常: 2 }

const visibleRows = computed(() => {
  return rows.value
    .filter((row) => row.risk !== '正常')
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
  activeCallout.value = ''
  page.value = 1
}

function resetSearch() {
  draftRange.value = [...defaultStatRange]
  appliedRange.value = [...defaultStatRange]
  activeCallout.value = ''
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

function toggleCallout(name) {
  activeCallout.value = activeCallout.value === name ? '' : name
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
            <span v-if="seriesVisible('general')"><i :style="{ background: riskSeries[0].color }"></i>一般问题 {{ hoverPoint.general }}次</span>
            <span v-if="seriesVisible('severe')"><i :style="{ background: riskSeries[1].color }"></i>严重问题 {{ hoverPoint.severe }}次</span>
            <span>质检 {{ hoverPoint.total }}通</span>
          </div>
        </div>
        <p v-else class="chart-empty">该时间段暂无质检记录</p>
      </article>

      <article class="stats-chart">
        <h2>扣分规则统计</h2>
        <div v-if="deductionCount" class="pie-chart">
          <svg :viewBox="`0 0 ${pieModel.board.width} ${pieModel.board.height}`" role="img" :aria-label="`扣分规则玫瑰图，按扣分次数，${periodLabel}`">
            <path v-for="group in pieModel.groups" :key="group.name" class="rose-group" :d="group.d" :fill="group.color" />
            <path v-for="slice in pieModel.petals" :key="slice.key" :d="slice.d" :fill="slice.color">
              <title>{{ slice.module }} / {{ slice.name }}</title>
            </path>
            <g
              v-for="item in pieModel.callouts"
              :key="item.key"
              class="rose-callout"
              :class="{ 'is-active': activeCallout === item.module }"
              @click="toggleCallout(item.module)"
            >
              <polyline class="rose-hit" :points="item.points" />
              <polyline :points="item.points" fill="none" :stroke="item.color" />
              <circle :cx="item.rimX" :cy="item.rimY" r="2.2" :fill="item.color" />
              <text :x="item.textX" :y="item.y - 7" :text-anchor="item.anchor" class="rose-label">{{ item.name }}</text>
              <text :x="item.textX" :y="item.y + 10" :text-anchor="item.anchor" class="rose-label-meta">{{ item.count }}次 {{ item.percent }}%</text>
            </g>
          </svg>
        </div>
        <p v-else class="chart-empty">该时间段暂无扣分</p>
      </article>
    </div>

    <div class="stats-panel">
      <el-table
        :data="pageRows"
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
              <span v-for="hit in row.hits" :key="hit.id" class="hit-tag">{{ hit.name }}</span>
            </div>
          </template>
        </el-table-column>
        <template #empty>该时间段暂无问题录音</template>
      </el-table>
      <div class="stats-pager">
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
</style>
