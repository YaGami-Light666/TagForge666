<template>
  <div class="dashboard">
    <header class="dashboard-header">
      <div class="header-left">
        <button class="back-btn" @click="$emit('back')">
          ← {{ $t('actions.backToHome') }}
        </button>
        <div class="project-info">
          <h2 class="project-name">{{ data.projectName }}</h2>
          <p class="project-path">{{ projectPath }}</p>
        </div>
      </div>
      <div class="header-right">
        <button class="generate-all-btn" @click="handleGenerateAll">
          ✨ {{ $t('actions.generateAll') }}
        </button>
      </div>
    </header>

    <div class="summary-cards">
      <div class="summary-card">
        <span class="summary-icon">📁</span>
        <div class="summary-content">
          <span class="summary-value">{{ data.totalFiles }}</span>
          <span class="summary-label">{{ $t('dashboard.summary.totalFiles') }}</span>
        </div>
      </div>
      <div class="summary-card warning">
        <span class="summary-icon">📄</span>
        <div class="summary-content">
          <span class="summary-value">{{ data.filesWithIssues }}</span>
          <span class="summary-label">{{ $t('dashboard.summary.filesWithIssues') }}</span>
        </div>
      </div>
      <div class="summary-card" :class="summaryCardClass">
        <span class="summary-icon">{{ summaryIcon }}</span>
        <div class="summary-content">
          <span class="summary-value">{{ totalItems }}</span>
          <span class="summary-label">{{ summaryLabel }}</span>
          <span v-if="hasOverwriteItems" class="summary-breakdown">
            ({{ data.totalMissing }} {{ $t('dashboard.summary.missing') }} + {{ data.totalOverwrite }} {{ $t('dashboard.summary.overwrite') }})
          </span>
        </div>
      </div>
    </div>

    <div v-if="totalItems === 0" class="empty-state">
      <span class="empty-icon">🎉</span>
      <h3>{{ $t('dashboard.empty.title') }}</h3>
      <p>{{ $t('dashboard.empty.description') }}</p>
    </div>

    <div v-else class="file-list">
      <div
        v-for="file in groupedResults"
        :key="file.filePath"
        class="file-card"
        :class="{ expanded: expandedFiles[file.filePath] }"
      >
        <div class="file-header" @click="toggleFile(file.filePath)">
          <div class="file-info">
            <span class="file-icon">📄</span>
            <span class="file-name">{{ file.fileName }}</span>
            <span class="file-path">{{ file.filePath }}</span>
          </div>
          <div class="file-meta">
            <span class="issue-badge">{{ $t('dashboard.fileCard.issues', { count: file.issues.length }) }}</span>
            <span class="expand-icon">{{ expandedFiles[file.filePath] ? '▼' : '▶' }}</span>
          </div>
        </div>

        <div v-if="expandedFiles[file.filePath]" class="file-details">
          <table class="issues-table">
            <thead>
              <tr>
                <th>{{ $t('dashboard.table.line') }}</th>
                <th>{{ $t('dashboard.table.tag') }}</th>
                <th>{{ $t('dashboard.table.content') }}</th>
                <th>{{ $t('dashboard.table.action') }}</th>
              </tr>
            </thead>
            <tbody>
              <template v-for="(issue, idx) in file.issues" :key="idx">
                <!-- Issue Row -->
                <tr 
                  :class="{ 
                    'row-expanded': expandedRowId === getRowId(issue),
                    'row-overwrite': issue.status === 'overwrite'
                  }"
                >
                  <td class="line-number">{{ issue.line }}</td>
                  <td>
                    <code class="tag-name">&lt;{{ issue.tag }}&gt;</code>
                    <span 
                      v-if="issue.status === 'overwrite'" 
                      class="overwrite-badge"
                      :title="$t('dashboard.table.willBeReplaced')"
                    >
                      🔄 {{ $t('dashboard.table.currentId') }}: {{ issue.existingId }}
                    </span>
                  </td>
                  <td class="content-cell">{{ issue.content || '—' }}</td>
                  <td>
                    <button 
                      class="fix-btn" 
                      :class="{ active: expandedRowId === getRowId(issue) }"
                      @click.stop="toggleInlineFix(issue, file)"
                      :disabled="isLoadingInline"
                    >
                      {{ expandedRowId === getRowId(issue) 
                          ? '▲ Close' 
                          : (issue.status === 'overwrite' ? $t('actions.update') : $t('actions.autoFix')) 
                      }}
                    </button>
                  </td>
                </tr>
                
                <!-- Inline Diff Row -->
                <tr v-if="expandedRowId === getRowId(issue)" class="inline-diff-row">
                  <td colspan="4">
                    <div class="inline-diff-content">
                      <div v-if="isLoadingInline" class="inline-loading">
                        <span class="spinner-sm"></span> Loading preview...
                      </div>
                      <div v-else-if="inlinePreview" class="diff-preview">
                        <div class="diff-header-bar">
                          <span class="diff-title">Preview: Line {{ issue.line }}</span>
                          <span class="diff-id">→ data-testid="{{ inlinePreview.testId }}"</span>
                        </div>
                        <div class="diff-lines">
                          <div class="diff-line diff-remove">
                            <span class="diff-indicator">-</span>
                            <pre class="diff-code">{{ inlinePreview.originalLine }}</pre>
                          </div>
                          <div class="diff-line diff-add">
                            <span class="diff-indicator">+</span>
                            <pre class="diff-code">{{ inlinePreview.newLine }}</pre>
                          </div>
                        </div>
                        <div class="diff-actions">
                          <button class="diff-btn confirm" @click="confirmInlineFix" :disabled="isApplyingInline">
                            {{ isApplyingInline ? '...' : '✅' }} Confirm
                          </button>
                          <button class="diff-btn cancel" @click="cancelInlineFix">
                            ❌ Cancel
                          </button>
                        </div>
                      </div>
                      <div v-else class="inline-error">
                        Failed to load preview
                      </div>
                    </div>
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps({
  data: {
    type: Object,
    required: true
  },
  projectPath: {
    type: String,
    default: ''
  }
})

const emit = defineEmits(['back', 'generateAll', 'autoFix', 'openConsole'])

const expandedFiles = ref({})
const expandedRowId = ref(null)
const isLoadingInline = ref(false)
const isApplyingInline = ref(false)
const inlinePreview = ref(null)
const currentInlineIssue = ref(null)
const currentInlineFile = ref(null)

// Computed properties for summary display
const totalItems = computed(() => {
  return (props.data.totalMissing || 0) + (props.data.totalOverwrite || 0)
})

const hasOverwriteItems = computed(() => {
  return (props.data.totalOverwrite || 0) > 0
})

const summaryIcon = computed(() => {
  if (totalItems.value === 0) return '✅'
  if (hasOverwriteItems.value) return '🔄'
  return '⚠️'
})

const summaryLabel = computed(() => {
  const { t } = useI18n()
  if (hasOverwriteItems.value) {
    return t('dashboard.summary.elementsFound')
  }
  return t('dashboard.summary.totalMissing')
})

const summaryCardClass = computed(() => {
  if (totalItems.value === 0) return 'success'
  if (hasOverwriteItems.value) return 'info'
  return 'danger'
})

const groupedResults = computed(() => {
  if (!props.data.results) return []

  const groups = {}
  for (const item of props.data.results) {
    if (!groups[item.filePath]) {
      groups[item.filePath] = {
        filePath: item.filePath,
        fileName: item.fileName,
        issues: []
      }
    }
    groups[item.filePath].issues.push(item)
  }
  return Object.values(groups).sort((a, b) => b.issues.length - a.issues.length)
})

function getRowId(issue) {
  return `${issue.filePath}:${issue.line}:${issue.tag}`
}

function toggleFile(filePath) {
  expandedFiles.value[filePath] = !expandedFiles.value[filePath]
}

function handleGenerateAll() {
  console.log('[Dashboard] Generate All clicked')
  emit('generateAll')
}

async function toggleInlineFix(issue, file) {
  const rowId = getRowId(issue)
  
  // If already expanded, close it
  if (expandedRowId.value === rowId) {
    cancelInlineFix()
    return
  }
  
  // Close any other expanded row
  expandedRowId.value = rowId
  currentInlineIssue.value = issue
  currentInlineFile.value = file
  inlinePreview.value = null
  isLoadingInline.value = true
  
  try {
    // Serialize issue to avoid Vue Proxy issues
    const serializableIssue = JSON.parse(JSON.stringify(issue))
    
    const result = await window.electronAPI.getGenerationPreview(
      props.projectPath,
      issue.filePath,
      [serializableIssue]
    )
    
    if (result.success && result.data && result.data.changes && result.data.changes.length > 0) {
      const change = result.data.changes.find(c => c.line === issue.line) || result.data.changes[0]
      inlinePreview.value = {
        originalLine: change.originalLine,
        newLine: change.newLine,
        testId: change.testId,
        fullContent: result.data.previewContent
      }
    } else {
      console.error('[Dashboard] Preview failed:', result.error)
    }
  } catch (error) {
    console.error('[Dashboard] Inline preview error:', error)
  } finally {
    isLoadingInline.value = false
  }
}

async function confirmInlineFix() {
  if (!currentInlineIssue.value || !currentInlineFile.value) return
  
  // Prepare the item for Generation Console
  const consoleItem = JSON.parse(JSON.stringify(currentInlineIssue.value))
  
  // Emit event to open Generation Console with this single item
  emit('openConsole', [consoleItem])
  
  // Close the inline preview
  cancelInlineFix()
}

function cancelInlineFix() {
  expandedRowId.value = null
  inlinePreview.value = null
  currentInlineIssue.value = null
  currentInlineFile.value = null
}
</script>

<style scoped>
.dashboard {
  padding: 1.5rem;
  max-width: 1000px;
  margin: 0 auto;
}

.dashboard-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 1.5rem;
  gap: 1rem;
}

.header-left {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.back-btn {
  background: none;
  border: none;
  color: #667eea;
  cursor: pointer;
  font-size: 0.9rem;
  padding: 0;
  text-align: left;
}

.back-btn:hover {
  text-decoration: underline;
}

.project-info {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.project-name {
  font-size: 1.5rem;
  font-weight: 700;
  color: #333;
  margin: 0;
}

.project-path {
  font-size: 0.8rem;
  color: #888;
  margin: 0;
  font-family: monospace;
}

.generate-all-btn {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: #fff;
  border: none;
  padding: 0.75rem 1.5rem;
  border-radius: 8px;
  cursor: pointer;
  font-size: 0.95rem;
  font-weight: 600;
  transition: all 0.2s ease;
  box-shadow: 0 4px 12px rgba(102, 126, 234, 0.3);
}

.generate-all-btn:hover {
  transform: translateY(-2px);
  box-shadow: 0 6px 16px rgba(102, 126, 234, 0.4);
}

.summary-cards {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 1rem;
  margin-bottom: 2rem;
}

.summary-card {
  background: #fff;
  border: 1px solid #e8e8e8;
  border-radius: 12px;
  padding: 1.25rem;
  display: flex;
  align-items: center;
  gap: 1rem;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
}

.summary-card.warning {
  border-color: #ffc107;
  background: linear-gradient(135deg, #fffbeb 0%, #fff 100%);
}

.summary-card.danger {
  border-color: #f44336;
  background: linear-gradient(135deg, #ffebee 0%, #fff 100%);
}

.summary-card.success {
  border-color: #4caf50;
  background: linear-gradient(135deg, #e8f5e9 0%, #fff 100%);
}

.summary-card.info {
  border-color: #2196f3;
  background: linear-gradient(135deg, #e3f2fd 0%, #fff 100%);
}

.summary-card.info .summary-value {
  color: #1565c0;
}

.summary-breakdown {
  font-size: 0.7rem;
  color: #888;
  margin-top: 0.2rem;
}

.summary-icon {
  font-size: 1.5rem;
}

.summary-content {
  display: flex;
  flex-direction: column;
}

.summary-value {
  font-size: 1.5rem;
  font-weight: 700;
  color: #333;
}

.summary-label {
  font-size: 0.8rem;
  color: #666;
}

.empty-state {
  text-align: center;
  padding: 3rem;
  background: #fff;
  border-radius: 12px;
  border: 1px solid #e8e8e8;
}

.empty-icon {
  font-size: 3rem;
  display: block;
  margin-bottom: 1rem;
}

.empty-state h3 {
  color: #4caf50;
  margin-bottom: 0.5rem;
}

.empty-state p {
  color: #666;
}

.file-list {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.file-card {
  background: #fff;
  border: 1px solid #e8e8e8;
  border-radius: 10px;
  overflow: hidden;
  transition: all 0.2s ease;
}

.file-card:hover {
  border-color: #667eea;
}

.file-card.expanded {
  border-color: #667eea;
  box-shadow: 0 4px 12px rgba(102, 126, 234, 0.15);
}

.file-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1rem 1.25rem;
  cursor: pointer;
  user-select: none;
}

.file-header:hover {
  background: #fafbff;
}

.file-info {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.file-icon {
  font-size: 1.2rem;
}

.file-name {
  font-weight: 600;
  color: #333;
}

.file-path {
  font-size: 0.8rem;
  color: #888;
  font-family: monospace;
}

.file-meta {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.issue-badge {
  background: #ffebee;
  color: #c62828;
  padding: 0.25rem 0.75rem;
  border-radius: 20px;
  font-size: 0.8rem;
  font-weight: 500;
}

.expand-icon {
  color: #888;
  font-size: 0.8rem;
}

.file-details {
  border-top: 1px solid #e8e8e8;
  padding: 0;
}

.issues-table {
  width: 100%;
  border-collapse: collapse;
}

.issues-table th {
  text-align: left;
  padding: 0.75rem 1rem;
  background: #f8f9fa;
  font-size: 0.8rem;
  font-weight: 600;
  color: #666;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.issues-table td {
  padding: 0.75rem 1rem;
  border-top: 1px solid #f0f0f0;
  font-size: 0.9rem;
}

.row-expanded {
  background: #f0f4ff;
}

.line-number {
  font-family: monospace;
  color: #667eea;
  font-weight: 600;
}

.tag-name {
  background: #f0f4ff;
  color: #667eea;
  padding: 0.15rem 0.5rem;
  border-radius: 4px;
  font-size: 0.85rem;
}

.content-cell {
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #666;
}

.row-overwrite {
  background: rgba(255, 193, 7, 0.08);
}

.row-overwrite:hover {
  background: rgba(255, 193, 7, 0.15);
}

.overwrite-badge {
  display: inline-block;
  margin-left: 0.5rem;
  padding: 0.15rem 0.5rem;
  background: #fff3e0;
  color: #e65100;
  border: 1px solid #ffcc80;
  border-radius: 4px;
  font-size: 0.75rem;
  font-family: monospace;
}

.fix-btn {
  background: #fff;
  border: 1px solid #667eea;
  color: #667eea;
  padding: 0.35rem 0.75rem;
  border-radius: 6px;
  cursor: pointer;
  font-size: 0.8rem;
  transition: all 0.2s ease;
}

.fix-btn:hover:not(:disabled) {
  background: #667eea;
  color: #fff;
}

.fix-btn.active {
  background: #667eea;
  color: #fff;
}

.fix-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* Inline Diff Row */
.inline-diff-row {
  background: #f8f9fa;
}

.inline-diff-row td {
  padding: 0 !important;
}

.inline-diff-content {
  padding: 1rem 1.25rem;
}

.inline-loading {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  color: #666;
  font-size: 0.85rem;
}

.spinner-sm {
  width: 16px;
  height: 16px;
  border: 2px solid #e5e7eb;
  border-top-color: #667eea;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
  display: inline-block;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.diff-preview {
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  overflow: hidden;
  background: #fff;
}

.diff-header-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.5rem 1rem;
  background: #f3f4f6;
  border-bottom: 1px solid #e5e7eb;
}

.diff-title {
  font-size: 0.8rem;
  font-weight: 600;
  color: #374151;
}

.diff-id {
  font-family: monospace;
  font-size: 0.75rem;
  color: #059669;
  background: #dcfce7;
  padding: 0.2rem 0.5rem;
  border-radius: 4px;
}

.diff-lines {
  font-family: 'SF Mono', Consolas, monospace;
  font-size: 0.8rem;
}

.diff-line {
  display: flex;
  padding: 0.5rem 1rem;
}

.diff-remove {
  background: #fef2f2;
  border-left: 3px solid #ef4444;
}

.diff-add {
  background: #f0fdf4;
  border-left: 3px solid #22c55e;
}

.diff-indicator {
  width: 20px;
  flex-shrink: 0;
  font-weight: 600;
}

.diff-remove .diff-indicator { color: #dc2626; }
.diff-add .diff-indicator { color: #16a34a; }

.diff-code {
  flex: 1;
  margin: 0;
  white-space: pre-wrap;
  word-break: break-all;
}

.diff-remove .diff-code { color: #991b1b; }
.diff-add .diff-code { color: #166534; }

.diff-actions {
  display: flex;
  gap: 0.5rem;
  padding: 0.75rem 1rem;
  background: #f9fafb;
  border-top: 1px solid #e5e7eb;
}

.diff-btn {
  padding: 0.5rem 1rem;
  border-radius: 6px;
  font-size: 0.85rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s;
}

.diff-btn.confirm {
  background: #10b981;
  border: none;
  color: #fff;
}

.diff-btn.confirm:hover:not(:disabled) {
  background: #059669;
}

.diff-btn.cancel {
  background: #fff;
  border: 1px solid #d1d5db;
  color: #374151;
}

.diff-btn.cancel:hover {
  background: #f3f4f6;
}

.diff-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.inline-error {
  color: #dc2626;
  font-size: 0.85rem;
  padding: 0.5rem;
}

@media (max-width: 768px) {
  .summary-cards {
    grid-template-columns: 1fr;
  }

  .dashboard-header {
    flex-direction: column;
  }

  .file-info {
    flex-wrap: wrap;
  }

  .file-path {
    width: 100%;
    margin-left: 2rem;
  }
}
</style>
