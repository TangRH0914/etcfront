<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import { inspectionRecords } from '@/data/inspectionRecords'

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

const router = useRouter()
const riskOptions = [
  { value: 0, label: '正常' },
  { value: 1, label: '一般问题' },
  { value: 2, label: '严重问题' },
]
const sortOptions = [
  { value: 'desc', label: '倒序' },
  { value: 'asc', label: '正序' },
]
const draft = ref({ keyword: '', dateRange: [], risk: '', sortBy: 'desc' })
const records = ref([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(10)
const loading = ref(false)
const mockRecords = inspectionRecords.map((record) => ({
  ...record,
  fileName: record.name,
  durationSeconds: record.duration,
  riskLevelName: record.risk,
}))

function clock(value) {
  const whole = Math.max(0, Math.floor(Number(value) || 0))
  const minutes = String(Math.floor(whole / 60)).padStart(2, '0')
  const seconds = String(whole % 60).padStart(2, '0')
  return `${minutes}:${seconds}`
}

async function loadRecords() {
  loading.value = true
  const [startDate, endDate] = draft.value.dateRange || []
  try {
    const keyword = draft.value.keyword.trim().toLowerCase()
    const riskLevelName = riskOptions.find((item) => item.value === draft.value.risk)?.label || ''
    const filtered = mockRecords
      .filter((record) => !keyword || record.fileName.toLowerCase().includes(keyword))
      .filter((record) => !riskLevelName || record.riskLevelName === riskLevelName)
      .filter((record) => {
        const date = record.recordedAt.slice(0, 10)
        return (!startDate || date >= startDate) && (!endDate || date <= endDate)
      })
      .sort((left, right) => {
        const reviewOrder = Number(right.manualReviewRequired) - Number(left.manualReviewRequired)
        if (reviewOrder) return reviewOrder
        const difference = Number(left.score) - Number(right.score)
        return draft.value.sortBy === 'asc' ? difference : -difference
      })
    const start = (page.value - 1) * pageSize.value
    records.value = filtered.slice(start, start + pageSize.value)
    total.value = filtered.length
  } catch (error) {
    records.value = []
    total.value = 0
    ElMessage.error(error.message)
  } finally {
    loading.value = false
    await nextTick()
    updateRowHeight()
  }
}

function applySearch() {
  page.value = 1
  loadRecords()
}

function resetSearch() {
  draft.value = { keyword: '', dateRange: [], risk: '', sortBy: 'desc' }
  page.value = 1
  loadRecords()
}

function handleSizeChange() {
  page.value = 1
  loadRecords()
}

function openRecord(record) {
  const id = typeof record === 'object' ? record.id : record
  const manualReviewRequired = typeof record === 'object' ? record.manualReviewRequired : undefined
  router.push({
    path: `/quality-inspection/${id}`,
    query: manualReviewRequired === undefined
      ? {}
      : { manualReviewRequired: manualReviewRequired ? '1' : '0' },
  })
}

const tableWrap = ref(null)
const rowHeight = ref(48)
let tableResizeObserver

function updateRowHeight() {
  const wrap = tableWrap.value
  const count = records.value.length
  if (!wrap || !count) {
    rowHeight.value = 48
    return
  }
  const header = wrap.querySelector('.el-table__header-wrapper')
  const available = wrap.clientHeight - (header?.offsetHeight || 0)
  rowHeight.value = Math.max(48, available / count)
}

onMounted(async () => {
  await loadRecords()
  if (tableWrap.value) {
    tableResizeObserver = new ResizeObserver(() => updateRowHeight())
    tableResizeObserver.observe(tableWrap.value)
  }
})

onBeforeUnmount(() => {
  tableResizeObserver?.disconnect()
})
</script>

<template>
  <section class="list-page">
    <div class="list-filter">
    <el-form :inline="true" class="list-form" @submit.prevent="applySearch">
      <el-form-item label="风险等级">
        <el-select v-model="draft.risk" placeholder="全部" clearable>
          <el-option label="全部" value="" />
          <el-option v-for="item in riskOptions" :key="item.value" :label="item.label" :value="item.value" />
        </el-select>
      </el-form-item>
      <el-form-item label="排序">
        <el-select v-model="draft.sortBy">
          <el-option v-for="item in sortOptions" :key="item.value" :label="item.label" :value="item.value" />
        </el-select>
      </el-form-item>
      <el-form-item label="时间">
        <el-date-picker
          v-model="draft.dateRange"
          type="daterange"
          value-format="YYYY-MM-DD"
          range-separator="至"
          start-placeholder="开始时间"
          end-placeholder="结束时间"
          unlink-panels
        />
      </el-form-item>
      <el-form-item label="文件名称">
        <el-input v-model="draft.keyword" class="name-input" placeholder="请输入文件名称" clearable />
      </el-form-item>
      <el-form-item>
        <el-button class="list-query" @click="applySearch">查询</el-button>
        <el-button class="list-reset" @click="resetSearch">重置</el-button>
      </el-form-item>
    </el-form>
    </div>

    <div class="list-panel">
    <div class="list-panel-head">
      <h2>智能质检列表</h2>
    </div>
    <div v-loading="loading" ref="tableWrap" class="list-table-wrap" :style="{ '--list-row-height': `${rowHeight}px` }">
      <el-table
        v-if="records.length"
        :data="records"
        class="list-table"
        :header-cell-style="{ color: '#6b7280', fontWeight: '600', background: '#f3f4f6' }"
        @row-click="(row) => openRecord(row)"
      >
        <el-table-column label="序号" width="72" align="center">
          <template #default="{ $index }"><span class="list-index">{{ (page - 1) * pageSize + $index + 1 }}</span></template>
        </el-table-column>
        <el-table-column prop="fileName" label="文件名称" width="240" align="center" show-overflow-tooltip />
        <el-table-column prop="recordedAt" label="时间" min-width="180" align="center" />
        <el-table-column label="时长" min-width="96" align="center">
          <template #default="{ row }">{{ clock(row.durationSeconds) }}</template>
        </el-table-column>
        <el-table-column label="得分" min-width="88" align="center">
          <template #default="{ row }"><span class="list-score">{{ row.score ?? '-' }}</span></template>
        </el-table-column>
        <el-table-column label="风险等级" min-width="128" align="center">
          <template #default="{ row }">
            <span class="list-risk" :class="row.riskLevelName">{{ row.riskLevelName }}</span>
          </template>
        </el-table-column>
        <el-table-column label="是否需要人工复核" min-width="164" align="center">
          <template #default="{ row }">
            <span class="list-review" :class="{ 'is-required': row.manualReviewRequired }">
              {{ row.manualReviewRequired ? '是' : '否' }}
            </span>
          </template>
        </el-table-column>
        <el-table-column label="操作" min-width="108" align="center">
          <template #default="{ row }">
            <el-button class="list-view" size="small" @click.stop="openRecord(row)">查看</el-button>
          </template>
        </el-table-column>
      </el-table>
      <div v-else-if="!loading" class="list-empty">暂无智能质检记录</div>
    </div>

    <div class="list-pager">
      <el-config-provider :locale="pagerLocale">
        <el-pagination
          v-model:current-page="page"
          v-model:page-size="pageSize"
          :total="total"
          :page-sizes="[10, 20, 50]"
          :pager-count="5"
          layout="prev, pager, next, sizes, jumper"
          background
          @current-change="loadRecords"
          @size-change="handleSizeChange"
        />
      </el-config-provider>
    </div>
    </div>
  </section>
</template>

<style scoped>
.list-page {
  width: 100%;
  height: calc(100vh - 136px);
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
  margin: 0 0 -16px;
  padding: 0;
  background: transparent;
}

.list-filter {
  flex: none;
  padding: 14px 16px;
  border-radius: 8px;
  background: #fff;
  box-shadow: 0 1px 2px rgba(31, 45, 61, 0.04);
}

.list-panel {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding: 0;
  overflow: hidden;
  border: 1px solid #e5e7eb;
  border-radius: 8px 8px 0 0;
  background: #fff;
  box-shadow: 0 1px 2px rgba(31, 45, 61, 0.04);
}

.list-panel-head {
  flex: none;
  padding: 16px 16px 12px;
}

.list-panel-head h2 {
  margin: 0;
  color: #1f2937;
  font-size: 22px;
  font-weight: 700;
}

.list-form {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  width: 100%;
  margin: 0;
  white-space: nowrap;
}

.list-form :deep(.el-form-item) {
  margin-right: 12px;
  margin-bottom: 0;
}

.list-form :deep(.el-form-item:last-child) {
  margin-right: 0;
  margin-left: auto;
}

.list-form :deep(.el-form-item__label) {
  padding-right: 8px;
}

.list-form :deep(.el-select) {
  width: 112px;
}

.list-form :deep(.el-date-editor--daterange) {
  width: 250px;
}

.list-form :deep(.name-input) {
  width: 168px;
}

.list-query {
  height: 32px;
  padding: 0 18px;
  color: #fff;
  background: #6eb0f5;
  border: 1px solid #6eb0f5;
  border-radius: 4px;
}

.list-query:hover,
.list-query:focus {
  color: #fff;
  background: #8bc2f8;
  border-color: #8bc2f8;
}

.list-reset {
  height: 32px;
  margin-left: 8px;
  padding: 0 18px;
  color: #606266;
  background: #fff;
  border: 1px solid #dcdfe6;
  border-radius: 4px;
}

.list-reset:hover,
.list-reset:focus {
  color: #409eff;
  background: #fff;
  border-color: #c6e2ff;
}

.list-table-wrap {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.list-table {
  height: 100%;
  cursor: pointer;
}

.list-empty {
  display: grid;
  height: 100%;
  min-height: 220px;
  place-items: center;
  color: #9aa3af;
  font-size: 13px;
}

.list-table :deep(.el-table__header-wrapper),
.list-table :deep(th.el-table__cell) {
  background: #f3f4f6;
}

.list-table :deep(th.el-table__cell) {
  height: 44px;
  border-bottom: 1px solid #e5e7eb;
  font-size: 15px;
}

.list-table :deep(.el-table__body tr) {
  height: var(--list-row-height, 48px);
}

.list-table :deep(td.el-table__cell) {
  height: var(--list-row-height, 48px);
  color: #374151;
  border-bottom: 1px solid #f3f4f6;
  font-size: 13px;
  vertical-align: middle;
}

.list-table :deep(.el-table__inner-wrapper::before) {
  display: none;
}

.list-table :deep(.el-table__body tr:hover > td.el-table__cell) {
  background: #f5f9ff;
}

.list-index {
  color: #9ca3af;
}

.list-score {
  color: #1f2937;
  font-weight: 600;
}

.list-risk {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 8px;
  border-radius: 4px;
  font-size: 12px;
  line-height: 1;
}

.list-risk.正常 {
  color: #3a9b5c;
  background: #eef8f1;
}

.list-risk.一般问题 {
  color: #d48806;
  background: #fff7e8;
}

.list-risk.严重问题 {
  color: #e15b64;
  background: #fff1f0;
}

.list-risk.未评分 {
  color: #6b7280;
  background: #f3f4f6;
}

.list-review {
  color: #3a9b5c;
  font-weight: 600;
}

.list-review.is-required {
  color: #e15b64;
}

.list-view {
  height: 28px;
  padding: 0 12px;
  color: #3b8ff0;
  background: #fff;
  border: 1px solid #d6e6fb;
  border-radius: 4px;
}

.list-view:hover,
.list-view:focus {
  color: #fff;
  background: #6eb0f5;
  border-color: #6eb0f5;
}

.list-pager {
  display: flex;
  justify-content: center;
  flex: none;
  margin: 0;
  padding: 12px 0 16px;
}

.list-pager :deep(.el-pagination) {
  --el-pagination-button-bg-color: #fff;
  --el-pagination-button-width: 32px;
  --el-pagination-button-height: 32px;
  --el-pagination-border-radius: 4px;
  --el-pagination-font-size: 14px;
  font-weight: 400;
  color: #606266;
}

.list-pager :deep(.el-pagination.is-background .btn-prev),
.list-pager :deep(.el-pagination.is-background .btn-next),
.list-pager :deep(.el-pagination.is-background .el-pager li) {
  min-width: 32px;
  height: 32px;
  margin: 0 4px;
  background: #fff;
  border: 1px solid #dcdfe6;
  border-radius: 4px;
  color: #606266;
  font-weight: 400;
}

.list-pager :deep(.el-pagination.is-background .btn-prev:disabled),
.list-pager :deep(.el-pagination.is-background .btn-next:disabled) {
  background: #fff;
  color: #c0c4cc;
}

.list-pager :deep(.el-pagination.is-background .btn-prev:hover:not(:disabled)),
.list-pager :deep(.el-pagination.is-background .btn-next:hover:not(:disabled)),
.list-pager :deep(.el-pagination.is-background .el-pager li:hover) {
  color: #409eff;
  border-color: #c6e2ff;
}

.list-pager :deep(.el-pagination.is-background .el-pager li.is-active) {
  background: #409eff;
  border-color: #409eff;
  color: #fff;
}

.list-pager :deep(.el-pagination.is-background .el-pager li.is-active:hover) {
  color: #fff;
  border-color: #409eff;
}

.list-pager :deep(.el-pagination__sizes) {
  margin-left: 8px;
}

.list-pager :deep(.el-pagination__sizes .el-select) {
  width: 112px;
}

.list-pager :deep(.el-pagination__sizes .el-select__wrapper) {
  min-height: 32px;
  border-radius: 4px;
  box-shadow: 0 0 0 1px #dcdfe6 inset;
}

.list-pager :deep(.el-pagination__jump) {
  margin-left: 8px;
  color: #606266;
}

.list-pager :deep(.el-pagination__editor.el-input) {
  width: 48px;
}

.list-pager :deep(.el-pagination__editor .el-input__wrapper) {
  border-radius: 4px;
  box-shadow: 0 0 0 1px #dcdfe6 inset;
}

@media (max-width: 760px) {
  .list-page {
    height: auto;
    min-height: calc(100vh - 124px);
    margin-bottom: -12px;
  }

  .list-filter {
    overflow-x: auto;
  }

  .list-table-wrap {
    overflow: auto;
  }

  .list-table {
    min-width: 900px;
  }
}
</style>
