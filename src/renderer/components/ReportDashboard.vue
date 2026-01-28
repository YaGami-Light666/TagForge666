<template>
  <div class="report-dashboard">
    <header class="report-header">
      <button class="back-btn" @click="handleGoHome">
        ← {{ $t('actions.backToHome') }}
      </button>
      <div class="header-title">
        <span class="success-icon">✅</span>
        <h2>{{ $t('report.title') }}</h2>
      </div>
      <p class="header-subtitle">{{ $t('report.subtitle') }}</p>
    </header>

    <div class="report-tabs">
      <button 
        class="tab-btn" 
        :class="{ active: activeTab === 'generated' }"
        @click="activeTab = 'generated'"
      >
        <span class="tab-icon">✨</span>
        {{ $t('report.tabs.generated') }} ({{ reportData.generated.length }})
      </button>
      <button 
        class="tab-btn" 
        :class="{ active: activeTab === 'overwritten' }"
        @click="activeTab = 'overwritten'"
      >
        <span class="tab-icon">🔄</span>
        {{ $t('report.tabs.overwritten') }} ({{ reportData.overwritten.length }})
      </button>
    </div>

    <div class="report-content">
      <div v-if="activeItems.length === 0" class="empty-state">
        <span class="empty-icon">📭</span>
        <p>{{ $t('report.empty') }}</p>
      </div>

      <table v-else class="report-table">
        <thead>
          <tr>
            <th>{{ $t('report.table.file') }}</th>
            <th>{{ $t('report.table.line') }}</th>
            <th>{{ $t('report.table.tag') }}</th>
            <th v-if="activeTab === 'overwritten'">{{ $t('report.table.oldId') }}</th>
            <th>{{ $t('report.table.newId') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(item, idx) in activeItems" :key="idx">
            <td class="file-cell">{{ getFileName(item.file) }}</td>
            <td class="line-cell">{{ item.line }}</td>
            <td><code class="tag-badge">&lt;{{ item.tag }}&gt;</code></td>
            <td v-if="activeTab === 'overwritten'" class="old-id-cell">
              {{ item.previousId || '—' }}
            </td>
            <td class="new-id-cell">
              <span class="id-badge" :class="activeTab">{{ item.testId }}</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="export-section">
      <h3>{{ $t('report.export.title') }}</h3>
      
      <div class="format-selector">
        <label class="format-option">
          <input type="radio" v-model="exportFormat" value="csv" />
          <span class="format-label">CSV</span>
        </label>
        <label class="format-option">
          <input type="radio" v-model="exportFormat" value="txt" />
          <span class="format-label">TXT</span>
        </label>
      </div>

      <div class="preview-box">
        <div class="preview-header">
          <span>{{ $t('report.export.preview') }}</span>
          <button class="copy-btn" @click="copyToClipboard" :disabled="!previewContent">
            📋 {{ $t('report.export.copy') }}
          </button>
        </div>
        <pre class="preview-content">{{ previewContent || $t('report.export.loading') }}</pre>
      </div>

      <button class="export-btn" @click="handleExport" :disabled="!previewContent || isExporting">
        {{ isExporting ? '...' : '📥' }} {{ $t('report.export.download') }}
      </button>

      <p v-if="exportMessage" class="export-message" :class="{ success: exportSuccess }">
        {{ exportMessage }}
      </p>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

const props = defineProps({
  reportData: {
    type: Object,
    required: true,
    default: () => ({ generated: [], overwritten: [] })
  }
})

const emit = defineEmits(['home'])

const activeTab = ref('generated')
const exportFormat = ref('csv')
const previewContent = ref('')
const isExporting = ref(false)
const exportMessage = ref('')
const exportSuccess = ref(false)

const activeItems = computed(() => {
  if (activeTab.value === 'generated') {
    return props.reportData.generated || []
  }
  return props.reportData.overwritten || []
})

function getFileName(filePath) {
  if (!filePath) return 'unknown'
  const parts = filePath.split(/[/\\]/)
  return parts[parts.length - 1]
}

async function loadPreview() {
  try {
    previewContent.value = ''
    // Sanitize reactive data to avoid IPC clone error
    const cleanData = JSON.parse(JSON.stringify(props.reportData))
    const content = await window.electronAPI.generateExport(cleanData, exportFormat.value)
    previewContent.value = content
  } catch (error) {
    console.error('[ReportDashboard] Load preview error:', error)
    previewContent.value = 'Error loading preview'
  }
}

async function handleExport() {
  if (!previewContent.value) return
  
  isExporting.value = true
  exportMessage.value = ''
  
  try {
    const defaultName = `tagforge-report-${Date.now()}.${exportFormat.value}`
    const result = await window.electronAPI.exportFile(
      previewContent.value, 
      defaultName, 
      exportFormat.value
    )
    
    if (result.success) {
      exportSuccess.value = true
      exportMessage.value = t('report.export.success')
    } else if (result.canceled) {
      exportMessage.value = ''
    } else {
      exportSuccess.value = false
      exportMessage.value = result.error || t('report.export.failed')
    }
  } catch (error) {
    console.error('[ReportDashboard] Export error:', error)
    exportSuccess.value = false
    exportMessage.value = error.message
  } finally {
    isExporting.value = false
  }
}

async function copyToClipboard() {
  if (!previewContent.value) return
  
  try {
    await navigator.clipboard.writeText(previewContent.value)
    exportMessage.value = t('report.export.copied')
    exportSuccess.value = true
    setTimeout(() => { exportMessage.value = '' }, 2000)
  } catch (error) {
    console.error('[ReportDashboard] Copy error:', error)
  }
}

// Watch format changes
watch(exportFormat, () => {
  loadPreview()
})

// Load on mount
onMounted(() => {
  loadPreview()
})

// Go back to home/dashboard
function handleGoHome() {
  emit('home')
}
</script>

<style scoped>
.report-dashboard {
  padding: 1.5rem;
  max-width: 900px;
  margin: 0 auto;
}

.report-header {
  text-align: center;
  margin-bottom: 1.5rem;
}

.back-btn {
  background: none;
  border: none;
  color: #667eea;
  cursor: pointer;
  font-size: 0.9rem;
  padding: 0;
  margin-bottom: 1rem;
  display: block;
  text-align: left;
}

.back-btn:hover {
  text-decoration: underline;
}

.header-title {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
}

.header-title h2 {
  margin: 0;
  font-size: 1.5rem;
  color: #333;
}

.success-icon {
  font-size: 1.5rem;
}

.header-subtitle {
  color: #666;
  margin: 0.5rem 0 0;
  font-size: 0.9rem;
}

.report-tabs {
  display: flex;
  gap: 0.5rem;
  margin-bottom: 1.5rem;
  background: #f5f5f5;
  padding: 4px;
  border-radius: 10px;
}

.tab-btn {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 0.75rem 1rem;
  border: none;
  background: transparent;
  border-radius: 8px;
  cursor: pointer;
  font-size: 0.9rem;
  font-weight: 500;
  color: #666;
  transition: all 0.2s ease;
}

.tab-btn:hover:not(.active) {
  background: rgba(255, 255, 255, 0.5);
}

.tab-btn.active {
  background: #fff;
  color: #333;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08);
}

.tab-icon {
  font-size: 1rem;
}

.report-content {
  background: #fff;
  border: 1px solid #e8e8e8;
  border-radius: 12px;
  overflow: hidden;
  margin-bottom: 1.5rem;
}

.empty-state {
  text-align: center;
  padding: 2rem;
  color: #888;
}

.empty-icon {
  font-size: 2rem;
  display: block;
  margin-bottom: 0.5rem;
}

.report-table {
  width: 100%;
  border-collapse: collapse;
}

.report-table th {
  text-align: left;
  padding: 0.75rem 1rem;
  background: #f8f9fa;
  font-size: 0.8rem;
  font-weight: 600;
  color: #666;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.report-table td {
  padding: 0.75rem 1rem;
  border-top: 1px solid #f0f0f0;
  font-size: 0.9rem;
}

.file-cell {
  font-family: monospace;
  color: #555;
}

.line-cell {
  font-family: monospace;
  color: #667eea;
  font-weight: 600;
}

.tag-badge {
  background: #f0f4ff;
  color: #667eea;
  padding: 0.15rem 0.5rem;
  border-radius: 4px;
  font-size: 0.85rem;
}

.old-id-cell {
  font-family: monospace;
  color: #999;
  text-decoration: line-through;
}

.new-id-cell {
  font-family: monospace;
}

.id-badge {
  display: inline-block;
  padding: 0.2rem 0.5rem;
  border-radius: 4px;
  font-size: 0.8rem;
}

.id-badge.generated {
  background: #e8f5e9;
  color: #2e7d32;
}

.id-badge.overwritten {
  background: #e3f2fd;
  color: #1565c0;
}

.export-section {
  background: #fff;
  border: 1px solid #e8e8e8;
  border-radius: 12px;
  padding: 1.25rem;
}

.export-section h3 {
  margin: 0 0 1rem;
  font-size: 1rem;
  color: #333;
}

.format-selector {
  display: flex;
  gap: 1rem;
  margin-bottom: 1rem;
}

.format-option {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  cursor: pointer;
}

.format-option input {
  accent-color: #667eea;
}

.format-label {
  font-size: 0.9rem;
  font-weight: 500;
}

.preview-box {
  border: 1px solid #e0e0e0;
  border-radius: 8px;
  overflow: hidden;
  margin-bottom: 1rem;
}

.preview-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.5rem 1rem;
  background: #f8f9fa;
  border-bottom: 1px solid #e0e0e0;
  font-size: 0.8rem;
  color: #666;
}

.copy-btn {
  background: transparent;
  border: 1px solid #ddd;
  padding: 0.25rem 0.5rem;
  border-radius: 4px;
  cursor: pointer;
  font-size: 0.75rem;
  transition: all 0.2s;
}

.copy-btn:hover:not(:disabled) {
  background: #f0f0f0;
}

.copy-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.preview-content {
  margin: 0;
  padding: 1rem;
  max-height: 200px;
  overflow: auto;
  font-size: 0.75rem;
  font-family: 'SF Mono', Consolas, monospace;
  background: #fafafa;
  white-space: pre-wrap;
  word-break: break-all;
}

.export-btn {
  width: 100%;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: #fff;
  border: none;
  padding: 0.875rem;
  border-radius: 8px;
  cursor: pointer;
  font-size: 0.95rem;
  font-weight: 600;
  transition: all 0.2s ease;
  box-shadow: 0 4px 12px rgba(102, 126, 234, 0.3);
}

.export-btn:hover:not(:disabled) {
  transform: translateY(-2px);
  box-shadow: 0 6px 16px rgba(102, 126, 234, 0.4);
}

.export-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.export-message {
  margin-top: 0.75rem;
  text-align: center;
  font-size: 0.85rem;
  color: #dc2626;
}

.export-message.success {
  color: #16a34a;
}
</style>
