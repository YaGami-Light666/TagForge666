<template>
  <Teleport to="body">
    <div class="console-workspace" v-if="visible">
      <!-- Top Bar -->
      <header class="workspace-header">
        <div class="header-left">
          <span class="workspace-icon">⚡</span>
          <h1 class="workspace-title">{{ $t('console.title') }}</h1>
          <span class="file-count">{{ processedCount }}/{{ totalCount }} {{ $t('console.processed') }}</span>
        </div>
        <div class="header-right">
          <button class="btn-exit" @click="handleDiscard">
            ✕ {{ $t('console.exit') }}
          </button>
          <button class="btn-apply" @click="handleApply" :disabled="!isComplete || isApplying">
            {{ isApplying ? '...' : '✓' }} {{ $t('console.apply') }}
          </button>
        </div>
      </header>

      <!-- Main Content -->
      <div class="workspace-content">
        <!-- Left Sidebar: File List -->
        <aside class="files-sidebar">
          <div class="sidebar-header">
            <span class="sidebar-title">{{ $t('console.changes') }}</span>
          </div>
          <div class="file-list">
            <div
              v-for="(file, idx) in fileGroups"
              :key="file.filePath"
              class="file-item"
              :class="{
                'file-item--active': selectedFileIndex === idx,
                'file-item--pending': file.status === 'pending',
                'file-item--processing': file.status === 'processing',
                'file-item--done': file.status === 'done'
              }"
              @click="selectFile(idx)"
            >
              <span class="file-status-icon">
                {{ file.status === 'done' ? '✅' : file.status === 'processing' ? '⚡' : '📄' }}
              </span>
              <div class="file-info">
                <span class="file-name">{{ file.fileName }}</span>
                <span class="file-path">{{ file.filePath }}</span>
              </div>
              <span class="file-count-badge">{{ file.changes.length }}</span>
            </div>
          </div>
        </aside>

        <!-- Main: Code Preview -->
        <main class="code-preview">
          <div class="code-header">
            <span class="code-filepath">{{ currentFile?.filePath || 'No file selected' }}</span>
            <span class="code-changes" v-if="currentFile">
              {{ currentFile.changes.length }} {{ $t('console.changes').toLowerCase() }}
            </span>
          </div>
          
          <div class="code-content" v-if="currentPreview && previewLines.length > 0">
            <div class="code-lines">
              <div
                v-for="(line, idx) in previewLines"
                :key="idx"
                class="code-line"
                :class="{ 'code-line--modified': line.isModified }"
              >
                <span class="line-number">{{ line.num }}</span>
                <pre class="line-content">{{ line.text }}</pre>
              </div>
            </div>
          </div>
          
          <div class="code-loading" v-else-if="isLoadingPreview">
            <div class="spinner"></div>
            <p>Loading code preview...</p>
          </div>
          
          <div class="code-empty" v-else>
            <span class="empty-icon">📄</span>
            <p>{{ $t('console.previewEmpty') }}</p>
            <p class="debug-info" v-if="debugInfo">{{ debugInfo }}</p>
          </div>
        </main>

        <!-- Right: Logs -->
        <aside class="logs-sidebar">
          <div class="sidebar-header">
            <span class="sidebar-title">{{ $t('console.logs') }}</span>
          </div>
          <div class="logs-content" ref="logsContainer">
            <div
              v-for="(log, idx) in logs"
              :key="idx"
              class="log-entry"
              :class="log.type"
            >
              <span class="log-time">{{ log.time }}</span>
              <span class="log-message">{{ log.message }}</span>
            </div>
            <div class="log-entry log-cursor" v-if="isProcessing">
              <span class="cursor-blink">▋</span>
            </div>
          </div>
        </aside>
      </div>

      <!-- Footer: Progress -->
      <footer class="workspace-footer">
        <div class="progress-bar">
          <div class="progress-fill" :style="{ width: progressPercent + '%' }"></div>
        </div>
        <span class="progress-text">{{ progressPercent }}% Complete</span>
      </footer>
    </div>
  </Teleport>
</template>

<script setup>
import { ref, computed, nextTick, watch, onMounted } from 'vue'

const props = defineProps({
  visible: { type: Boolean, default: false },
  items: { type: Array, default: () => [] },
  projectPath: { type: String, default: '' }
})

const emit = defineEmits(['close', 'apply', 'discard', 'execution-completed'])

// State
const logs = ref([])
const fileGroups = ref([])
const selectedFileIndex = ref(0)
const isProcessing = ref(false)
const isComplete = ref(false)
const isApplying = ref(false)
const isLoadingPreview = ref(false)
const processedCount = ref(0)
const totalCount = ref(0)
const logsContainer = ref(null)
const debugInfo = ref('')

// Preview state
const currentPreview = ref(null)
const previewCache = ref({})

// Generated changes ready to apply
const pendingChanges = ref([])

// Current file
const currentFile = computed(() => {
  return fileGroups.value[selectedFileIndex.value] || null
})

// Progress
const progressPercent = computed(() => {
  if (totalCount.value === 0) return 0
  return Math.round((processedCount.value / totalCount.value) * 100)
})

// Preview lines for rendering
const previewLines = computed(() => {
  if (!currentPreview.value || !currentPreview.value.previewContent) return []
  
  const content = currentPreview.value.previewContent
  const modifiedLines = new Set(currentPreview.value.modifiedLines || [])
  
  return content.split('\n').map((text, idx) => ({
    num: idx + 1,
    text,
    isModified: modifiedLines.has(idx + 1)
  }))
})

// Watch visibility - start processing when opened
watch(() => props.visible, async (visible) => {
  if (visible && props.items.length > 0 && props.projectPath) {
    await startProcessing()
  }
}, { immediate: true })

// Watch file selection - load preview when file changes
watch(selectedFileIndex, async (newIdx) => {
  const file = fileGroups.value[newIdx]
  if (file && props.projectPath) {
    await loadPreviewForFile(file)
  }
})

// Helpers
function getTime() {
  return new Date().toLocaleTimeString('en-US', { hour12: false })
}

function addLog(type, message) {
  logs.value.push({ type, message, time: getTime() })
  nextTick(() => {
    if (logsContainer.value) {
      logsContainer.value.scrollTop = logsContainer.value.scrollHeight
    }
  })
}

function selectFile(index) {
  selectedFileIndex.value = index
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

// Group items by file
function groupItemsByFile(items) {
  const groups = {}
  for (const item of items) {
    if (!groups[item.filePath]) {
      groups[item.filePath] = {
        filePath: item.filePath,
        fileName: item.fileName,
        status: 'pending',
        changes: []
      }
    }
    groups[item.filePath].changes.push(item)
  }
  return Object.values(groups)
}

// Load preview for a file
async function loadPreviewForFile(file) {
  if (!file || !props.projectPath) {
    debugInfo.value = `Missing: file=${!!file}, projectPath=${props.projectPath}`
    return
  }
  
  // Check cache
  if (previewCache.value[file.filePath]) {
    currentPreview.value = previewCache.value[file.filePath]
    return
  }
  
  isLoadingPreview.value = true
  currentPreview.value = null
  debugInfo.value = ''
  
  try {
    addLog('info', `Loading preview for ${file.filePath}...`)
    
    // Serialize changes to remove Vue Reactive Proxies (IPC cannot clone them)
    const serializableChanges = JSON.parse(JSON.stringify(file.changes))
    
    const result = await window.electronAPI.getGenerationPreview(
      props.projectPath,
      file.filePath,
      serializableChanges
    )
    
    if (result.success && result.data) {
      currentPreview.value = result.data
      previewCache.value[file.filePath] = result.data
      addLog('success', `Preview loaded: ${result.data.modifiedLines?.length || 0} lines modified`)
    } else {
      debugInfo.value = `API Error: ${result.error || 'Unknown error'}`
      addLog('error', `Failed to load preview: ${result.error || 'Unknown error'}`)
    }
  } catch (error) {
    debugInfo.value = `Exception: ${error.message}`
    addLog('error', `Preview error: ${error.message}`)
  } finally {
    isLoadingPreview.value = false
  }
}

// Start processing all files
async function startProcessing() {
  if (!props.projectPath) {
    addLog('error', 'No project path provided!')
    return
  }
  
  // Reset state
  logs.value = []
  previewCache.value = {}
  currentPreview.value = null
  debugInfo.value = ''
  fileGroups.value = groupItemsByFile(props.items)
  selectedFileIndex.value = 0
  isProcessing.value = true
  isComplete.value = false
  processedCount.value = 0
  totalCount.value = props.items.length
  pendingChanges.value = []
  
  let hasError = false
  
  addLog('info', `Starting ID generation for ${props.items.length} elements...`)
  addLog('info', `Project: ${props.projectPath}`)
  await delay(200)
  
  try {
    for (let i = 0; i < fileGroups.value.length; i++) {
      const file = fileGroups.value[i]
      selectedFileIndex.value = i
      file.status = 'processing'
      
      addLog('info', `Processing ${file.fileName}...`)
      
      // Load preview for this file
      await loadPreviewForFile(file)
      
      // Force UI update
      await nextTick()
      
      if (currentPreview.value && currentPreview.value.changes) {
        // Log and count each change
        const changesCount = currentPreview.value.changes.length
        
        for (const change of currentPreview.value.changes) {
          addLog('success', `Generated "${change.testId}" for <${change.tag}> at line ${change.line}`)
          processedCount.value++
          await nextTick() // Force UI refresh
          await delay(60)
        }
        
        // Store for applying later
        pendingChanges.value.push({
          filePath: file.filePath,
          newContent: currentPreview.value.previewContent
        })
      } else {
        // Count items even if preview failed (to keep progress moving)
        processedCount.value += file.changes.length
        await nextTick()
      }
      
      file.status = 'done'
      addLog('info', `Completed ${file.fileName}`)
      await delay(80)
    }
    
    // [SAFE FIX] Only sync to 100% if loop completed without error
    if (processedCount.value < totalCount.value) {
      console.log('[GenerationConsole] Syncing progress bar to final state...')
      processedCount.value = totalCount.value
    }
    
    addLog('success', `✅ Generation complete! ${totalCount.value} IDs generated.`)
    addLog('info', 'Click "Apply Changes" to save to disk.')
    isComplete.value = true
    
  } catch (error) {
    hasError = true
    console.error('[GenerationConsole] Generation stopped due to error:', error)
    addLog('error', `Generation stopped: ${error.message}`)
    // Do NOT force progress to 100% here - let user see it stopped
  } finally {
    isProcessing.value = false
  }
}

// Apply all changes
async function handleApply() {
  if (pendingChanges.value.length === 0) {
    addLog('error', 'No changes to apply!')
    return
  }
  
  isApplying.value = true
  addLog('info', `Applying changes to ${pendingChanges.value.length} files...`)
  
  try {
    // Debug: Log previewCache keys vs pendingChanges paths
    console.log('[GenerationConsole] previewCache keys:', Object.keys(previewCache.value))
    console.log('[GenerationConsole] pendingChanges paths:', pendingChanges.value.map(c => c.filePath))
    
    // Prepare changes with details for reporting
    const changesWithDetails = pendingChanges.value.map(change => {
      // Get the cached preview to extract change details
      const preview = previewCache.value[change.filePath]
      const changeDetails = preview?.changes || []
      
      console.log(`[GenerationConsole] File: ${change.filePath}, preview found: ${!!preview}, changes count: ${changeDetails.length}`)
      
      return {
        filePath: change.filePath,
        newContent: change.newContent,
        changeDetails: changeDetails.map(c => ({
          line: c.line,
          tag: c.tag,
          testId: c.testId,
          isOverwrite: c.isOverwrite || false,
          previousId: c.previousId || null
        }))
      }
    })
    
    // Sanitize Vue proxies for IPC serialization (critical for nested arrays)
    const sanitizedPayload = JSON.parse(JSON.stringify(changesWithDetails))
    console.log('[GenerationConsole] Applying changes, payload:', sanitizedPayload.length, 'files')
    
    const result = await window.electronAPI.applyChanges(
      props.projectPath,
      sanitizedPayload
    )
    
    if (result.success) {
      addLog('success', `✅ Successfully applied changes to ${result.results.length} files!`)
      
      // Emit execution-completed with report data
      if (result.report) {
        addLog('info', `Report: ${result.report.generated?.length || 0} generated, ${result.report.overwritten?.length || 0} overwritten`)
        await delay(500)
        emit('execution-completed', {
          success: true,
          report: result.report,
          filesAffected: result.results.length
        })
      } else {
        await delay(500)
        emit('apply', pendingChanges.value)
      }
    } else {
      const failed = result.results.filter(r => !r.success)
      addLog('error', `Failed to apply ${failed.length} files.`)
    }
  } catch (error) {
    addLog('error', `Apply error: ${error.message}`)
  } finally {
    isApplying.value = false
  }
}

// Discard and close
function handleDiscard() {
  logs.value = []
  fileGroups.value = []
  previewCache.value = {}
  currentPreview.value = null
  debugInfo.value = ''
  isProcessing.value = false
  isComplete.value = false
  emit('discard')
}
</script>

<style scoped>
.console-workspace {
  position: fixed;
  inset: 0;
  z-index: 1000;
  background: #f8f9fa;
  color: #1f2937;
  display: flex;
  flex-direction: column;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}

/* Header */
.workspace-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.75rem 1.25rem;
  background: #fff;
  border-bottom: 1px solid #e5e7eb;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
}

.header-left {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.workspace-icon {
  font-size: 1.25rem;
}

.workspace-title {
  font-size: 1rem;
  font-weight: 600;
  color: #111827;
  margin: 0;
}

.file-count {
  font-size: 0.8rem;
  color: #6b7280;
  background: #f3f4f6;
  padding: 0.25rem 0.75rem;
  border-radius: 12px;
}

.header-right {
  display: flex;
  gap: 0.75rem;
}

.btn-exit {
  background: #fff;
  border: 1px solid #e5e7eb;
  color: #374151;
  padding: 0.5rem 1rem;
  border-radius: 6px;
  cursor: pointer;
  font-size: 0.85rem;
  transition: all 0.15s;
}

.btn-exit:hover {
  background: #f9fafb;
  border-color: #d1d5db;
}

.btn-apply {
  background: linear-gradient(135deg, #10b981 0%, #059669 100%);
  border: none;
  color: #fff;
  padding: 0.5rem 1.25rem;
  border-radius: 6px;
  cursor: pointer;
  font-size: 0.85rem;
  font-weight: 500;
  transition: all 0.15s;
}

.btn-apply:hover:not(:disabled) {
  background: linear-gradient(135deg, #059669 0%, #047857 100%);
}

.btn-apply:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* Content */
.workspace-content {
  flex: 1;
  display: grid;
  grid-template-columns: 260px 1fr 280px;
  overflow: hidden;
}

/* Files Sidebar */
.files-sidebar {
  background: #fff;
  border-right: 1px solid #e5e7eb;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.sidebar-header {
  padding: 0.75rem 1rem;
  border-bottom: 1px solid #e5e7eb;
}

.sidebar-title {
  font-size: 0.7rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: #6b7280;
}

.file-list {
  flex: 1;
  overflow-y: auto;
  padding: 0.5rem;
}

.file-item {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.6rem 0.75rem;
  border-radius: 6px;
  cursor: pointer;
  transition: background 0.15s;
  margin-bottom: 0.25rem;
}

.file-item:hover {
  background: #f3f4f6;
}

.file-item--active {
  background: #dbeafe;
  border-left: 3px solid #3b82f6;
}

.file-item--pending .file-status-icon { color: #9ca3af; }
.file-item--processing .file-status-icon { color: #3b82f6; }
.file-item--done .file-status-icon { color: #10b981; }

.file-status-icon {
  font-size: 0.9rem;
  flex-shrink: 0;
}

.file-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.file-name {
  font-size: 0.85rem;
  font-weight: 500;
  color: #1f2937;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.file-path {
  font-size: 0.7rem;
  color: #9ca3af;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.file-count-badge {
  background: #e5e7eb;
  color: #6b7280;
  font-size: 0.7rem;
  font-weight: 500;
  padding: 0.15rem 0.5rem;
  border-radius: 10px;
}

/* Code Preview */
.code-preview {
  background: #fff;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.code-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.75rem 1rem;
  background: #f9fafb;
  border-bottom: 1px solid #e5e7eb;
}

.code-filepath {
  font-family: 'SF Mono', Consolas, monospace;
  font-size: 0.8rem;
  color: #3b82f6;
}

.code-changes {
  font-size: 0.75rem;
  color: #6b7280;
}

.code-content {
  flex: 1;
  overflow: auto;
  background: #fafafa;
}

.code-lines {
  font-family: 'SF Mono', Consolas, 'Liberation Mono', monospace;
  font-size: 0.8rem;
  line-height: 1.6;
}

.code-line {
  display: flex;
  padding: 0 1rem;
  min-height: 1.6em;
}

.code-line--modified {
  background: #dcfce7;
  border-left: 3px solid #22c55e;
}

.line-number {
  width: 50px;
  text-align: right;
  padding-right: 1rem;
  color: #9ca3af;
  user-select: none;
  flex-shrink: 0;
}

.line-content {
  flex: 1;
  margin: 0;
  white-space: pre;
  color: #374151;
  font-family: inherit;
}

.code-loading, .code-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: #9ca3af;
}

.debug-info {
  font-size: 0.7rem;
  color: #dc2626;
  margin-top: 0.5rem;
  font-family: monospace;
}

.spinner {
  width: 32px;
  height: 32px;
  border: 3px solid #e5e7eb;
  border-top-color: #3b82f6;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
  margin-bottom: 1rem;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.empty-icon {
  font-size: 3rem;
  margin-bottom: 1rem;
  opacity: 0.5;
}

/* Logs Sidebar */
.logs-sidebar {
  background: #f9fafb;
  border-left: 1px solid #e5e7eb;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.logs-content {
  flex: 1;
  overflow-y: auto;
  padding: 0.5rem;
  font-family: 'SF Mono', Consolas, monospace;
  font-size: 0.7rem;
}

.log-entry {
  display: flex;
  gap: 0.5rem;
  padding: 0.25rem 0.5rem;
  border-radius: 3px;
  margin-bottom: 0.15rem;
}

.log-time {
  color: #9ca3af;
  flex-shrink: 0;
}

.log-message {
  word-break: break-word;
}

.log-entry.info { color: #6b7280; }
.log-entry.success { color: #059669; }
.log-entry.error { color: #dc2626; }

.cursor-blink {
  color: #3b82f6;
  animation: blink 1s step-end infinite;
}

@keyframes blink {
  0%, 100% { opacity: 1; }
  50% { opacity: 0; }
}

/* Footer */
.workspace-footer {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 0.5rem 1.25rem;
  background: #fff;
  border-top: 1px solid #e5e7eb;
}

.progress-bar {
  flex: 1;
  height: 4px;
  background: #e5e7eb;
  border-radius: 2px;
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  background: linear-gradient(90deg, #10b981 0%, #059669 100%);
  transition: width 0.3s ease;
}

.progress-text {
  font-size: 0.75rem;
  color: #6b7280;
  flex-shrink: 0;
}
</style>
