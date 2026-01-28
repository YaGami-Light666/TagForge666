<template>
  <div class="app-container">
    <header class="app-header">
      <div class="header-content">
        <div class="logo-section">
          <h1 class="app-title">{{ $t('app.title') }}</h1>
          <p class="app-subtitle">{{ $t('app.subtitle') }}</p>
        </div>
        <button class="lang-switch" @click="toggleLocale">
          🌐 {{ $t('actions.switchLang') }}
        </button>
      </div>
    </header>

    <main class="app-main">
      <template v-if="!showDashboard">
        <div
          class="drop-zone"
          :class="dropZoneClass"
          @dragover.prevent="handleDragOver"
          @dragleave.prevent="handleDragLeave"
          @drop.prevent="handleDrop"
          @click="handleZoneClick"
        >
          <!-- Loading State -->
          <div v-if="isScanning" class="loading-overlay">
            <div class="spinner"></div>
            <p>{{ $t('home.scanning') }}</p>
          </div>

          <!-- Error State -->
          <div v-else-if="hasDropError" class="drop-zone-content error-content">
            <span class="drop-icon error-icon">❌</span>
            <p class="drop-text error-text">{{ $t('errors.invalidPath') }}</p>
            <p class="error-detail">{{ scanResult.error }}</p>
            <p class="drop-hint">{{ $t('home.dropHintRetry') }}</p>
          </div>

          <!-- Success State -->
          <div v-else-if="hasValidProject" class="drop-zone-content success-content">
            <span class="drop-icon success-icon">✅</span>
            <p class="drop-text project-name">{{ scanResult.data.projectName }}</p>
            <p class="project-path">{{ currentProjectPath }}</p>
            <p class="drop-hint">{{ $t('home.dropHintSwitch') }}</p>
          </div>

          <!-- Initial State -->
          <div v-else class="drop-zone-content">
            <span class="drop-icon">{{ isDragOver ? '📂' : '📁' }}</span>
            <p class="drop-text">{{ dropZoneText }}</p>
            <p class="drop-hint">{{ $t('home.dropHint') }}</p>
          </div>
        </div>

        <!-- Status Cards - Only show on success -->
        <div v-if="hasValidProject" class="status-cards">
          <div class="status-card">
            <div class="card-header">
              <span class="card-icon">🔷</span>
              <span class="card-title">{{ $t('result.frameworkDetected') }}</span>
            </div>
            <div class="card-value success">
              <span class="check-icon">✅</span>
              {{ scanResult.data.framework }}
            </div>
          </div>

          <div class="status-card">
            <div class="card-header">
              <span class="card-icon">📄</span>
              <span class="card-title">{{ $t('result.fileCount') }}</span>
            </div>
            <div class="card-value">
              <span class="file-icon">📁</span>
              {{ fileCountText }}
            </div>
          </div>

          <div class="status-card">
            <div class="card-header">
              <span class="card-icon">🔒</span>
              <span class="card-title">{{ $t('result.namingStandard') }}</span>
            </div>
            <div class="card-value success">
              <span class="check-icon">✅</span>
              {{ $t('result.kebabCase') }}
            </div>
          </div>
        </div>

        <!-- Config Section - Only show on success -->
        <div v-if="hasValidProject" class="config-section">
          <h3 class="config-title">{{ $t('config.title') }}</h3>
          
          <div class="config-options">
            <div class="strategy-label">{{ $t('config.strategyLabel') }}</div>
            <div class="segmented-control">
              <button 
                class="segment segment--incremental" 
                :class="{ 'segment--active': scanStrategy === 'incremental' }"
                @click="scanStrategy = 'incremental'"
              >
                <span class="segment-icon">✨</span>
                <span class="segment-text">{{ $t('config.smartFill') }}</span>
              </button>
              <button 
                class="segment segment--full" 
                :class="{ 'segment--active': scanStrategy === 'full' }"
                @click="scanStrategy = 'full'"
              >
                <span class="segment-icon">🔄</span>
                <span class="segment-text">{{ $t('config.overwriteAll') }}</span>
              </button>
            </div>
            <p class="strategy-hint">
              {{ scanStrategy === 'incremental' ? $t('config.smartFillHint') : $t('config.overwriteAllHint') }}
            </p>
          </div>

          <button class="confirm-btn" @click="handleConfirm" :disabled="isScanning">
            {{ $t('actions.confirm') }}
          </button>
        </div>
      </template>

      <Dashboard
        v-else
        :data="deepScanResult"
        :projectPath="currentProjectPath"
        @back="handleBackToHome"
        @generateAll="handleGenerateAll"
        @autoFix="handleAutoFix"
        @openConsole="handleOpenConsole"
      />
    </main>

    <!-- Generation Console Modal -->
    <GenerationConsole
      :visible="showConsole"
      :items="consoleItems"
      :projectPath="currentProjectPath"
      @apply="handleApplyChanges"
      @discard="handleDiscardChanges"
      @execution-completed="handleExecutionCompleted"
    />

    <!-- Report Dashboard -->
    <div v-if="showReport" class="report-overlay">
      <ReportDashboard
        :reportData="lastReportData"
        @home="handleReportClose"
      />
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import Dashboard from './components/Dashboard.vue'
import GenerationConsole from './components/GenerationConsole.vue'
import ReportDashboard from './components/ReportDashboard.vue'

const { locale, t } = useI18n()

// Reactive state
const isDragOver = ref(false)
const isScanning = ref(false)
const scanResult = ref(null)
const deepScanResult = ref(null)
const currentProjectPath = ref('')
const showDashboard = ref(false)

// Config options - single strategy choice
// 'incremental' = Smart Fill (skip existing), 'full' = Overwrite All
const scanStrategy = ref('incremental')

// Generation Console state
const showConsole = ref(false)
const consoleItems = ref([])

// Report Dashboard state
const showReport = ref(false)
const lastReportData = ref({ generated: [], overwritten: [] })

// Computed properties
const hasDropError = computed(() => {
  return scanResult.value && !scanResult.value.success
})

const hasValidProject = computed(() => {
  return scanResult.value && scanResult.value.success
})

const dropZoneClass = computed(() => {
  return {
    'drop-zone--active': isDragOver.value,
    'drop-zone--success': hasValidProject.value,
    'drop-zone--error': hasDropError.value
  }
})

const dropZoneText = computed(() => {
  if (isDragOver.value) {
    return t('home.dropActive')
  }
  return t('home.dragDropText')
})

const fileCountText = computed(() => {
  if (scanResult.value && scanResult.value.data) {
    return t('result.filesFound', { count: scanResult.value.data.fileCount })
  }
  return ''
})

// Toggle language
function toggleLocale() {
  locale.value = locale.value === 'en' ? 'zh' : 'en'
}

// Drag events
function handleDragOver() {
  isDragOver.value = true
}

function handleDragLeave() {
  isDragOver.value = false
}

// Core project processing logic (reusable)
async function processProject(folderPath) {
  if (!folderPath) return

  currentProjectPath.value = folderPath
  isScanning.value = true
  scanResult.value = null
  deepScanResult.value = null
  
  // Save project path for persistence
  try {
    await window.electronAPI.saveLastProject(folderPath)
  } catch (e) {
    console.warn('[App] Failed to save project path:', e)
  }

  try {
    const basicResult = await window.electronAPI.scanProject(folderPath)
    scanResult.value = basicResult
  } catch (error) {
    scanResult.value = {
      success: false,
      error: error.message || 'Unknown error'
    }
  } finally {
    isScanning.value = false
  }
}

// Load session on startup (restore workflow state)
onMounted(async () => {
  try {
    const session = await window.electronAPI.getSession()
    console.log('[App] Loaded session:', session)
    
    if (session.projectPath && session.sessionState !== 'IDLE') {
      // Restore strategy first (before processing)
      if (session.strategy) {
        scanStrategy.value = session.strategy
        console.log('[App] Restored strategy:', session.strategy)
      }
      
      // Restore project
      await processProject(session.projectPath)
      
      // Restore to correct stage based on state
      if (session.sessionState === 'PREVIEW' && hasValidProject.value) {
        // Trigger deep scan and show dashboard
        await handleConfirm()
      }
      // If READY, just show strategy selection (already done by processProject)
    }
  } catch (e) {
    console.warn('[App] Failed to load session:', e)
  }
})

// Handle drop
async function handleDrop(event) {
  isDragOver.value = false

  const files = event.dataTransfer.files
  if (!files || files.length === 0) return

  const droppedPath = files[0].path
  await processProject(droppedPath)
}

// Handle click to browse
async function handleZoneClick() {
  if (isScanning.value) return

  try {
    const selectedPath = await window.electronAPI.selectFolder()
    if (selectedPath) {
      await processProject(selectedPath)
    }
  } catch (error) {
    console.error('Failed to open folder dialog:', error)
  }
}

// Handle confirm - Trigger deep scan and go to Dashboard
async function handleConfirm() {
  if (!currentProjectPath.value || !hasValidProject.value) return

  isScanning.value = true
  
  // DEBUG: Log current strategy selection
  console.log('[App] handleConfirm called with strategy:', scanStrategy.value)

  try {
    // Convert scanStrategy to config object
    // IMPORTANT: 'incremental' = Smart Fill (skip existing)
    //            'full' = Overwrite All (incremental: false)
    const isIncremental = scanStrategy.value === 'incremental'
    const config = { incremental: isIncremental }
    
    console.log('[App] Calling deepScan with config:', config)
    
    const deepResult = await window.electronAPI.deepScan(currentProjectPath.value, config)
    
    if (deepResult.success) {
      deepScanResult.value = deepResult.data
      showDashboard.value = true
      
      // Save state as PREVIEW with current strategy
      await window.electronAPI.saveSession(
        currentProjectPath.value, 
        'PREVIEW', 
        scanStrategy.value
      )
    } else {
      scanResult.value = {
        success: false,
        error: deepResult.error || 'Deep scan failed'
      }
    }
  } catch (error) {
    scanResult.value = {
      success: false,
      error: error.message || 'Unknown error'
    }
  } finally {
    isScanning.value = false
  }
}

// Reset and go back to home
function handleBackToHome() {
  showDashboard.value = false
  scanResult.value = null
  deepScanResult.value = null
  currentProjectPath.value = ''
}

// Handle generate all - Open console with all items
function handleGenerateAll() {
  if (deepScanResult.value && deepScanResult.value.results) {
    consoleItems.value = [...deepScanResult.value.results]
    showConsole.value = true
  }
}

// Handle auto fix single item - legacy handler
function handleAutoFix(issue) {
  consoleItems.value = [issue]
  showConsole.value = true
}

// Handle open console from Dashboard inline confirm
function handleOpenConsole(items) {
  if (items && items.length > 0) {
    consoleItems.value = [...items]
    showConsole.value = true
  }
}

// Handle apply changes from console (legacy)
function handleApplyChanges(changes) {
  console.log('[App] Applying changes:', changes)
  showConsole.value = false
  consoleItems.value = []
}

// Handle execution completed from console
async function handleExecutionCompleted(payload) {
  console.log('[App] Execution completed:', payload)
  showConsole.value = false
  consoleItems.value = []
  
  // Clear session - workflow is complete
  try {
    await window.electronAPI.clearSession()
    console.log('[App] Session cleared after successful execution')
  } catch (e) {
    console.warn('[App] Failed to clear session:', e)
  }
  
  if (payload && payload.report) {
    lastReportData.value = payload.report
    showReport.value = true
  }
}

// Handle discard changes from console
function handleDiscardChanges() {
  showConsole.value = false
  consoleItems.value = []
}

// Handle report close - go back to dashboard and refresh
async function handleReportClose() {
  showReport.value = false
  lastReportData.value = { generated: [], overwritten: [] }
  
  // Refresh the deep scan to show updated results
  if (currentProjectPath.value) {
    try {
      const config = { incremental: scanStrategy.value === 'incremental' }
      const refreshResult = await window.electronAPI.deepScan(currentProjectPath.value, config)
      if (refreshResult.success) {
        deepScanResult.value = refreshResult.data
      }
    } catch (error) {
      console.error('[App] Refresh scan error:', error)
    }
  }
}
</script>

<style>
* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

body {
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, sans-serif;
  background: linear-gradient(135deg, #f5f7fa 0%, #e4e8ec 100%);
  min-height: 100vh;
  color: #333;
}

.app-container {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  padding: 1.5rem 2rem;
}

.app-header {
  margin-bottom: 2rem;
}

.header-content {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.logo-section {
  display: flex;
  flex-direction: column;
}

.app-title {
  font-size: 1.8rem;
  font-weight: 700;
  background: linear-gradient(90deg, #667eea 0%, #764ba2 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
}

.app-subtitle {
  color: #666;
  font-size: 0.9rem;
  margin-top: 0.2rem;
}

.lang-switch {
  background: #fff;
  border: 1px solid #e0e0e0;
  color: #333;
  padding: 0.5rem 1rem;
  border-radius: 20px;
  cursor: pointer;
  font-size: 0.85rem;
  transition: all 0.2s ease;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.05);
}

.lang-switch:hover {
  background: #f5f5f5;
  border-color: #667eea;
  transform: translateY(-1px);
}

.app-main {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2rem;
}

/* Drop Zone */
.drop-zone {
  width: 100%;
  max-width: 700px;
  min-height: 200px;
  border: 2px dashed #c0c0c0;
  border-radius: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #fff;
  cursor: pointer;
  transition: all 0.3s ease;
  position: relative;
  overflow: hidden;
}

.drop-zone:hover {
  border-color: #667eea;
  background: #fafbff;
}

.drop-zone--active {
  border-color: #667eea;
  background: linear-gradient(135deg, #f0f4ff 0%, #e8edff 100%);
  border-style: solid;
  transform: scale(1.02);
}

.drop-zone--success {
  border-color: #4caf50;
  border-style: solid;
  background: linear-gradient(135deg, #f1f8e9 0%, #fff 100%);
}

.drop-zone--error {
  border-color: #f44336;
  border-style: solid;
  background: linear-gradient(135deg, #ffebee 0%, #fff 100%);
}

.drop-zone-content {
  text-align: center;
  padding: 2rem;
}

.drop-icon {
  font-size: 3rem;
  display: block;
  margin-bottom: 1rem;
}

.success-icon {
  font-size: 2.5rem;
}

.error-icon {
  font-size: 2.5rem;
}

.drop-text {
  font-size: 1.1rem;
  color: #444;
  margin-bottom: 0.5rem;
  font-weight: 500;
}

.project-name {
  font-size: 1.2rem;
  font-weight: 600;
  color: #2e7d32;
}

.project-path {
  font-size: 0.8rem;
  color: #666;
  font-family: monospace;
  margin-bottom: 0.5rem;
  word-break: break-all;
  max-width: 500px;
}

.error-text {
  color: #c62828;
}

.error-detail {
  font-size: 0.85rem;
  color: #e53935;
  margin-bottom: 0.5rem;
  background: rgba(244, 67, 54, 0.1);
  padding: 0.5rem 1rem;
  border-radius: 6px;
}

.drop-hint {
  color: #888;
  font-size: 0.85rem;
}

.error-content .drop-hint {
  color: #999;
}

.success-content .drop-hint {
  color: #66bb6a;
}

/* Loading Overlay */
.loading-overlay {
  position: absolute;
  inset: 0;
  background: rgba(255, 255, 255, 0.95);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1rem;
}

.spinner {
  width: 40px;
  height: 40px;
  border: 3px solid #e0e0e0;
  border-top-color: #667eea;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

/* Status Cards */
.status-cards {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 1.5rem;
  width: 100%;
  max-width: 700px;
}

.status-card {
  background: #fff;
  border: 1px solid #e8e8e8;
  border-radius: 12px;
  padding: 1.25rem;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
  transition: all 0.2s ease;
}

.status-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
}

.card-header {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 0.75rem;
}

.card-icon {
  font-size: 1.2rem;
}

.card-title {
  font-size: 0.85rem;
  color: #666;
  font-weight: 500;
}

.card-value {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.95rem;
  font-weight: 600;
  color: #333;
}

.card-value.success {
  color: #4caf50;
}

.check-icon, .file-icon {
  font-size: 1rem;
}

/* Config Section */
.config-section {
  width: 100%;
  max-width: 700px;
  background: #fff;
  border: 1px solid #e8e8e8;
  border-radius: 12px;
  padding: 1.5rem;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
}

.config-title {
  font-size: 1rem;
  font-weight: 600;
  color: #333;
  margin-bottom: 1.25rem;
}

.config-options {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin-bottom: 1.5rem;
}

.strategy-label {
  font-size: 0.9rem;
  font-weight: 500;
  color: #555;
}

.segmented-control {
  display: flex;
  background: #f0f0f0;
  border-radius: 12px;
  padding: 4px;
  gap: 4px;
}

.segment {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 0.75rem 1rem;
  border: none;
  background: transparent;
  border-radius: 10px;
  cursor: pointer;
  font-size: 0.9rem;
  font-weight: 500;
  color: #666;
  transition: all 0.25s ease;
}

.segment:hover:not(.segment--active) {
  background: rgba(255, 255, 255, 0.5);
}

.segment-icon {
  font-size: 1.1rem;
}

.segment-text {
  white-space: nowrap;
}

/* Incremental (Smart Fill) - Green theme */
.segment--incremental.segment--active {
  background: linear-gradient(135deg, #4caf50 0%, #43a047 100%);
  color: #fff;
  box-shadow: 0 2px 8px rgba(76, 175, 80, 0.35);
}

/* Full (Overwrite All) - Warning Red theme */
.segment--full.segment--active {
  background: linear-gradient(135deg, #ef5350 0%, #e53935 100%);
  color: #fff;
  box-shadow: 0 2px 8px rgba(239, 83, 80, 0.35);
}

.strategy-hint {
  font-size: 0.8rem;
  color: #888;
  padding-left: 0.25rem;
}

.confirm-btn {
  width: 100%;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: #fff;
  border: none;
  padding: 1rem;
  border-radius: 10px;
  cursor: pointer;
  font-size: 1rem;
  font-weight: 600;
  transition: all 0.2s ease;
  box-shadow: 0 4px 12px rgba(102, 126, 234, 0.3);
}

.confirm-btn:hover:not(:disabled) {
  transform: translateY(-2px);
  box-shadow: 0 6px 16px rgba(102, 126, 234, 0.4);
}

.confirm-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

@media (max-width: 600px) {
  .status-cards {
    grid-template-columns: 1fr;
  }
}

.report-overlay {
  position: fixed;
  inset: 0;
  z-index: 900;
  background: linear-gradient(135deg, #f5f7fa 0%, #e4e8ec 100%);
  overflow-y: auto;
}
</style>