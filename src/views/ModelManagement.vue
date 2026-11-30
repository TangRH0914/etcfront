<script setup>
import { reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { activateModel, deleteModel, modelConfigs, saveModel } from '@/data/modelConfigStore'

const groups = [
  { kind: 'asr', title: 'ASR 识别接口' },
  { kind: 'llm', title: '大语言模型接口' },
]

const editing = ref(false)
const editKind = ref('asr')
const form = reactive(emptyForm())

function emptyForm() {
  return {
    id: '',
    name: '',
    method: 'POST',
    endpoint: '',
    model: '',
    appId: '',
    apiKey: '',
    timeout: 60,
    note: '',
    params: [],
    headers: [],
    bodyParams: [],
    bodyType: 'none',
    bodyText: '',
    responseText: '',
  }
}

function copyList(list) {
  return Array.isArray(list) ? list.map((item) => ({ ...item })) : []
}

function openEdit(kind, entry) {
  editKind.value = kind
  Object.assign(form, emptyForm(), entry, {
    params: copyList(entry.params),
    headers: copyList(entry.headers),
    bodyParams: copyList(entry.bodyParams),
  })
  editing.value = true
}

function filled(value) {
  return String(value ?? '').trim().length > 0
}

function save() {
  if (!filled(form.name) || !filled(form.endpoint)) {
    ElMessage.warning('请填写名称和配置地址')
    return
  }
  saveModel(editKind.value, form)
  editing.value = false
  ElMessage.success('已保存')
}

function use(kind, entry) {
  if (entry.active) {
    ElMessage.success('已启用')
    return
  }
  activateModel(kind, entry.id)
  ElMessage.success(`已启用「${entry.name}」`)
}

async function remove(kind, entry) {
  try {
    await ElMessageBox.confirm(`删除「${entry.name || '该接口'}」后，质检调用将不再使用该接口。`, '删除接口', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  deleteModel(kind, entry.id)
  ElMessage.success('已删除')
}

function keyText(value) {
  return String(value || '').trim() ? '已填写' : '未填写'
}
</script>

<template>
  <section class="models-page">
    <section v-for="group in groups" :key="group.kind" class="model-group">
      <h2>{{ group.title }}</h2>
      <el-table
        :data="modelConfigs[group.kind]"
        class="model-table"
        empty-text="还没有接口"
        :header-cell-style="{ color: '#6b7280', fontWeight: '600', background: '#f3f4f6' }"
      >
        <el-table-column prop="name" label="名称" min-width="140" align="center" show-overflow-tooltip />
        <el-table-column prop="appId" label="APPID" min-width="120" align="center" show-overflow-tooltip />
        <el-table-column prop="endpoint" label="配置地址" min-width="240" align="center" show-overflow-tooltip />
        <el-table-column label="API密钥" min-width="100" align="center">
          <template #default="{ row }">{{ keyText(row.apiKey) }}</template>
        </el-table-column>
        <el-table-column prop="timeout" label="超时" width="88" align="center" />
        <el-table-column label="是否启用" width="110" align="center">
          <template #default="{ row }">
            <em class="enabled-mark" :class="{ 'is-on': row.active }">{{ row.active ? '启用' : '未启用' }}</em>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="188" align="center">
          <template #default="{ row }">
            <div class="row-actions">
              <button type="button" @click="openEdit(group.kind, row)">编辑</button>
              <button type="button" @click="use(group.kind, row)">启用</button>
              <button type="button" class="is-danger" @click="remove(group.kind, row)">删除</button>
            </div>
          </template>
        </el-table-column>
      </el-table>
    </section>

    <el-dialog v-model="editing" title="编辑接口" width="480px" append-to-body>
      <div class="edit-form">
        <label>
          <span>名称</span>
          <el-input v-model="form.name" placeholder="接口名称" />
        </label>
        <label>
          <span>APPID</span>
          <el-input v-model="form.appId" placeholder="应用标识" />
        </label>
        <label>
          <span>配置地址</span>
          <el-input v-model="form.endpoint" placeholder="https://" />
        </label>
        <label>
          <span>API密钥</span>
          <el-input v-model="form.apiKey" type="password" show-password placeholder="没有鉴权要求可留空" />
        </label>
        <label>
          <span>超时</span>
          <el-input-number v-model="form.timeout" :min="5" :max="300" :step="5" controls-position="right" />
        </label>
      </div>
      <template #footer>
        <el-button @click="editing = false">取消</el-button>
        <el-button class="models-save" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<style scoped>
.models-page {
  height: calc(100vh - 136px);
  margin-bottom: -16px;
  overflow: auto;
  border: 1px solid #e5e7eb;
  border-radius: 8px 8px 0 0;
  background: #fff;
}

.model-group { padding: 16px 16px 8px; }
.model-group + .model-group { border-top: 1px solid #eef0f3; }
.model-group h2 { margin: 0 0 12px; color: #1f2937; font-size: 22px; font-weight: 700; }

.model-table :deep(.el-table__header-wrapper),
.model-table :deep(th.el-table__cell) { background: #f3f4f6; }
.model-table :deep(th.el-table__cell) {
  height: 44px;
  border-bottom: 1px solid #e5e7eb;
  font-size: 14px;
}
.model-table :deep(td.el-table__cell) {
  height: 48px;
  color: #374151;
  border-bottom: 1px solid #f3f4f6;
  font-size: 13px;
}
.model-table :deep(.el-table__inner-wrapper::before) { display: none; }
.model-table :deep(.el-table__body tr:hover > td.el-table__cell) { background: #f5f9ff; }

.enabled-mark {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border-radius: 4px;
  background: #f3f4f6;
  color: #9ca3af;
  font-size: 12px;
  font-style: normal;
  font-weight: 700;
  line-height: 22px;
}
.enabled-mark.is-on { background: #eef5ff; color: #2f7cf6; }
.row-actions { display: inline-flex; align-items: center; gap: 14px; }
.row-actions button { padding: 0; color: #2f7cf6; background: transparent; font-size: 13px; }
.row-actions button:hover { color: #1d6fe0; }
.row-actions .is-danger { color: #e11d48; }
.row-actions .is-danger:hover { color: #be123c; }

.edit-form { display: flex; flex-direction: column; gap: 14px; }
.edit-form label { display: flex; align-items: center; gap: 12px; }
.edit-form label > span { flex: 0 0 64px; color: #6b7280; font-size: 13px; text-align: right; }
.edit-form label :deep(.el-input),
.edit-form :deep(.el-input-number) { flex: 1; width: auto; }
.models-save {
  color: #fff;
  background: #6eb0f5;
  border-color: #6eb0f5;
}
.models-save:hover,
.models-save:focus { color: #fff; background: #8bc2f8; border-color: #8bc2f8; }

@media (max-width: 760px) {
  .models-page { height: calc(100vh - 124px); margin-bottom: -12px; }
}
</style>
