/**
 * Preload Script - IPC Bridge
 * Exposes safe APIs to the renderer process via contextBridge
 * 
 * NOTE: Must use CommonJS syntax (require) for Electron preload scripts
 */
const { contextBridge, ipcRenderer } = require('electron')

// Expose protected methods to renderer
contextBridge.exposeInMainWorld('electronAPI', {
    /**
     * Open folder selection dialog
     * @returns {Promise<string|null>} - Selected folder path or null if cancelled
     */
    selectFolder: () => ipcRenderer.invoke('dialog:openFolder'),

    /**
     * Scan a project folder for Vue files (basic validation)
     * @param {string} folderPath - Absolute path to the project folder
     * @returns {Promise<object>} - Validation result
     */
    scanProject: (folderPath) => ipcRenderer.invoke('scan-project', folderPath),

    /**
     * Deep scan a project for elements needing data-testid
     * @param {string} folderPath - Absolute path to the project folder
     * @param {Object} config - Configuration { incremental: boolean }
     * @returns {Promise<object>} - Deep scan result with elements
     */
    deepScan: (folderPath, config = { incremental: true }) =>
        ipcRenderer.invoke('deep-scan', folderPath, config),

    /**
     * Get list of Vue files in project
     * @param {string} folderPath - Absolute path to the project folder
     * @returns {Promise<string[]>} - Array of Vue file paths
     */
    getVueFiles: (folderPath) => ipcRenderer.invoke('get-vue-files', folderPath),

    /**
     * Get generation preview for a file (in-memory, no file write)
     * @param {string} projectPath - Project root path
     * @param {string} relativePath - Relative path to the file
     * @param {Array} missingItems - Items to inject
     * @returns {Promise<object>} - Preview result with original/new content
     */
    getGenerationPreview: (projectPath, relativePath, missingItems) =>
        ipcRenderer.invoke('get-generation-preview', projectPath, relativePath, missingItems),

    /**
     * Apply changes to files (write to disk)
     * @param {string} projectPath - Project root path
     * @param {Array} changes - Array of { filePath, newContent, changeDetails }
     * @returns {Promise<object>} - Result with report { generated, overwritten }
     */
    applyChanges: (projectPath, changes) =>
        ipcRenderer.invoke('apply-changes', projectPath, changes),

    /**
     * Generate export data in specified format
     * @param {Object} reportData - Report data { generated: [], overwritten: [] }
     * @param {string} format - 'csv' or 'txt'
     * @returns {Promise<string>} - Formatted export content
     */
    generateExport: (reportData, format) =>
        ipcRenderer.invoke('generate-export', reportData, format),

    /**
     * Export report to file
     * @param {string} content - File content
     * @param {string} defaultName - Default file name
     * @param {string} format - File format extension
     * @returns {Promise<object>} - { success, filePath }
     */
    exportFile: (content, defaultName, format) =>
        ipcRenderer.invoke('export-file', content, defaultName, format),

    /**
     * Get session data (path + state)
     * @returns {Promise<{projectPath: string|null, sessionState: string}>}
     */
    getSession: () => ipcRenderer.invoke('get-session'),

    /**
     * Save session (path + state + strategy)
     * @param {string} projectPath
     * @param {string} sessionState - 'IDLE' | 'READY' | 'PREVIEW'
     * @param {string} strategy - 'incremental' | 'full'
     */
    saveSession: (projectPath, sessionState, strategy) =>
        ipcRenderer.invoke('save-session', projectPath, sessionState, strategy),

    /**
     * Clear session (after workflow completion)
     */
    clearSession: () => ipcRenderer.invoke('clear-session'),

    // Legacy APIs
    getLastProject: () => ipcRenderer.invoke('get-last-project'),
    saveLastProject: (projectPath) =>
        ipcRenderer.invoke('save-last-project', projectPath),

    /**
     * App version info
     */
    version: '1.0.0'
})
