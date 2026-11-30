<script setup>
import { computed, ref } from 'vue'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import { inspectionJobs, progressStages } from '@/data/inspectionProgress'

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

const jobs = inspectionJobs()
const total = jobs.length
const done = jobs.filter((job) => job.status === 'done').length
const percent = total ? Math.round((done / total) * 100) : 0

const stages = progressStages.map((stage) => ({
  ...stage,
  count: jobs.filter((job) => job.stage === stage.id).length,
}))

const queue = jobs
  .filter((job) => job.status !== 'done')
  .sort((left, right) => {
    const order = { running: 0, queued: 1, failed: 2 }
    return order[left.status] - order[right.status] || right.progress - left.progress
  })

const page = ref(1)
const pageSize = ref(10)
const pageRows = computed(() => {
  const start = (page.value - 1) * pageSize.value
  return queue.slice(start, start + pageSize.value)
})

const period = computed(() => {
  const times = jobs.filter((job) => job.status !== 'done').map((job) => job.recordedAt).sort()
  if (!times.length) return null
  const end = times[times.length - 1]
  return { start: times[0], end: end === times[0] ? '' : end }
})

function statusText(status) {
  if (status === 'running') return '处理中'
  if (status === 'failed') return '失败'
  return '等待'
}
</script>

<template>
  <section class="home-page">
    <header class="home-head">
      <h2>质检进度</h2>
      <span v-if="period" class="home-batch">时间范围：{{ period.start }}<template v-if="period.end"><br>至 {{ period.end }}</template></span>
    </header>

    <div class="overall">
      <div class="overall-copy">
        <strong>{{ percent }}%</strong>
        <span>已完成 {{ done }} / {{ total }}</span>
      </div>
      <div class="overall-bar" role="img" :aria-label="`已完成百分之${percent}`">
        <i :style="{ width: `${percent}%` }" />
      </div>
    </div>

    <div class="stage-row">
      <article v-for="stage in stages" :key="stage.id" class="stage-card" :class="`is-${stage.id}`">
        <span>{{ stage.label }}</span>
        <strong>{{ stage.count }}</strong>
      </article>
    </div>

    <section class="queue">
      <h3>后台处理队列</h3>
      <el-table
        :data="pageRows"
        class="queue-table"
        empty-text="当前没有待处理录音"
        :header-cell-style="{ color: '#6b7280', fontWeight: '600', background: '#f3f4f6' }"
      >
        <el-table-column label="序号" align="center">
          <template #default="{ $index }"><span class="queue-index">{{ (page - 1) * pageSize + $index + 1 }}</span></template>
        </el-table-column>
        <el-table-column prop="name" label="文件名称" align="center" show-overflow-tooltip />
        <el-table-column label="进度" align="center">
          <template #default="{ row }">
            <div class="progress-cell">
              <div class="progress-bar" :class="`is-${row.status}`"><i :style="{ width: `${row.progress}%` }" /></div>
              <span>{{ row.progress }}%</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column prop="recordedAt" label="录音时间" align="center" />
        <el-table-column label="状态" align="center">
          <template #default="{ row }">
            <em class="status-mark" :class="`is-${row.status}`">{{ statusText(row.status) }}</em>
          </template>
        </el-table-column>
      </el-table>
      <div class="queue-pager">
        <el-config-provider :locale="pagerLocale">
          <el-pagination
            v-model:current-page="page"
            v-model:page-size="pageSize"
            :total="queue.length"
            :page-sizes="[10, 20, 50]"
            :pager-count="5"
            layout="prev, pager, next, sizes, jumper"
            background
          />
        </el-config-provider>
      </div>
    </section>
  </section>
</template>

<style scoped>
.home-page {
  height: calc(100vh - 136px);
  margin-bottom: -16px;
  overflow: auto;
  padding: 16px;
  border: 1px solid #e5e7eb;
  border-radius: 8px 8px 0 0;
  background: #fff;
}

.home-head { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.home-head h2 { margin: 0; color: #1f2937; font-size: 22px; font-weight: 700; }
.home-batch {
  flex: 0 0 auto;
  margin: 0;
  padding: 4px 10px;
  border: 1px solid #b9d6fb;
  border-radius: 4px;
  background: #eef5ff;
  color: #2f7cf6;
  font-size: 13px;
  font-weight: 700;
  line-height: 20px;
  text-align: right;
}
.overall { margin-top: 16px; }
.overall-copy { display: flex; align-items: baseline; gap: 10px; }
.overall-copy strong { color: #1f2937; font-size: 28px; font-weight: 700; line-height: 1; }
.overall-copy span { color: #6b7280; font-size: 13px; }
.overall-bar { height: 8px; margin-top: 10px; overflow: hidden; border-radius: 4px; background: #eef0f3; }
.overall-bar i { display: block; height: 100%; border-radius: 4px; background: #6eb0f5; }

.stage-row {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 12px;
  margin-top: 16px;
}
.stage-card {
  min-width: 0;
  padding: 12px 14px;
  border: 1px solid #eef0f3;
  border-radius: 8px;
  background: #fbfcfd;
}
.stage-card span { display: block; color: #6b7280; font-size: 13px; }
.stage-card strong { display: block; margin-top: 6px; color: #1f2937; font-size: 22px; font-weight: 700; line-height: 1; }
.stage-card.is-asr strong { color: #d48806; }
.stage-card.is-scoring strong { color: #2f7cf6; }
.stage-card.is-done strong { color: #1d8d73; }
.stage-card.is-failed strong { color: #e11d48; }

.queue { margin-top: 18px; }
.queue h3 { margin: 0 0 12px; color: #1f2937; font-size: 15px; font-weight: 700; }
.queue-index { color: #9ca3af; }
.queue-table :deep(.el-table__header),
.queue-table :deep(.el-table__body) { table-layout: fixed; width: 100% !important; }
.queue-table :deep(colgroup col:nth-child(1)) { width: 80px !important; }
.queue-table :deep(colgroup col:nth-child(2)),
.queue-table :deep(colgroup col:nth-child(3)),
.queue-table :deep(colgroup col:nth-child(4)) { width: calc((100% - 208px) / 3) !important; }
.queue-table :deep(colgroup col:nth-child(5)) { width: 128px !important; }
.queue-table :deep(.el-table__body .cell) { width: 100% !important; }
.queue-table :deep(.el-table__header-wrapper),
.queue-table :deep(th.el-table__cell) { background: #f3f4f6; }
.queue-table :deep(th.el-table__cell) { height: 44px; border-bottom: 1px solid #e5e7eb; font-size: 14px; }
.queue-table :deep(td.el-table__cell) { height: 48px; color: #374151; border-bottom: 1px solid #f3f4f6; font-size: 13px; }
.queue-table :deep(.el-table__inner-wrapper::before) { display: none; }
.queue-table :deep(.el-table__body tr:hover > td.el-table__cell) { background: #f5f9ff; }

.progress-cell { display: flex; align-items: center; gap: 8px; width: 100%; }
.progress-bar { flex: 1; height: 6px; overflow: hidden; border-radius: 3px; background: #eef0f3; }
.progress-bar i { display: block; height: 100%; border-radius: 3px; background: #6eb0f5; }
.progress-bar.is-failed i { background: #e11d48; }
.progress-cell span { flex: 0 0 36px; color: #6b7280; font-size: 12px; text-align: right; }
.status-mark {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border-radius: 4px;
  background: #f3f4f6;
  color: #6b7280;
  font-size: 12px;
  font-style: normal;
  font-weight: 700;
  line-height: 22px;
}
.status-mark.is-running { background: #eef5ff; color: #2f7cf6; }
.status-mark.is-failed { background: #fff1f3; color: #e11d48; }

.queue-pager {
  display: flex;
  justify-content: center;
  padding: 12px 0 4px;
}
.queue-pager :deep(.el-pagination) {
  --el-pagination-button-bg-color: #fff;
  --el-pagination-button-width: 32px;
  --el-pagination-button-height: 32px;
  --el-pagination-border-radius: 4px;
  --el-pagination-font-size: 14px;
  font-weight: 400;
  color: #606266;
}
.queue-pager :deep(.el-pagination.is-background .btn-prev),
.queue-pager :deep(.el-pagination.is-background .btn-next),
.queue-pager :deep(.el-pagination.is-background .el-pager li) {
  min-width: 32px;
  height: 32px;
  margin: 0 4px;
  background: #fff;
  border: 1px solid #dcdfe6;
  border-radius: 4px;
  color: #606266;
  font-weight: 400;
}
.queue-pager :deep(.el-pagination.is-background .el-pager li.is-active) {
  background: #409eff;
  border-color: #409eff;
  color: #fff;
}
.queue-pager :deep(.el-pagination__sizes) { margin-left: 8px; }
.queue-pager :deep(.el-pagination__sizes .el-select) { width: 112px; }

@media (max-width: 960px) {
  .stage-row { grid-template-columns: 1fr 1fr; }
}

@media (max-width: 760px) {
  .home-page { height: calc(100vh - 124px); margin-bottom: -12px; }
}
</style>
