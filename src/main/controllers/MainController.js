/**
 * MainController - Core Logic Layer
 * Handles IPC messages and orchestrates business logic
 */
import { dialog } from 'electron'
import path from 'node:path'
import * as FileAdapter from '../services/FileAdapter.js'

/**
 * Handle folder selection dialog
 */
export async function handleSelectFolder(event) {
    const result = await dialog.showOpenDialog({
        properties: ['openDirectory'],
        title: 'Select Vue.js Project Folder'
    })

    if (result.canceled || result.filePaths.length === 0) {
        return null
    }

    return result.filePaths[0]
}

/**
 * Handle scan-project IPC request (basic validation)
 */
export async function handleScanProject(event, folderPath) {
    console.log('[MainController] Scanning project:', folderPath)

    const result = await FileAdapter.checkProject(folderPath)

    if (!result.isValid) {
        console.log('[MainController] Invalid project:', result.message)
        return { success: false, error: result.message }
    }

    console.log('[MainController] Project validated:', result.projectInfo)

    return {
        success: true,
        data: {
            framework: result.projectInfo.framework,
            fileCount: result.projectInfo.vueFileCount,
            projectName: result.projectInfo.name,
            namingStandard: 'kebab-case'
        }
    }
}

/**
 * Handle deep-scan IPC request (AST analysis)
 * @param {Object} event - IPC event
 * @param {string} folderPath - Project folder path
 * @param {Object} config - Configuration object { incremental: boolean }
 */
export async function handleDeepScan(event, folderPath, config = { incremental: true }) {
    console.log('[MainController] handleDeepScan called')
    console.log('[MainController] folderPath:', folderPath)
    console.log('[MainController] config received:', JSON.stringify(config))
    console.log('[MainController] config.incremental =', config?.incremental, 'type:', typeof config?.incremental)

    const validation = await FileAdapter.checkProject(folderPath)

    if (!validation.isValid) {
        console.log('[MainController] Invalid project for deep scan:', validation.message)
        return { success: false, error: validation.message }
    }

    const scanResult = await FileAdapter.scanProjectFiles(folderPath, config)

    if (!scanResult.success) {
        console.log('[MainController] Deep scan failed:', scanResult.error)
        return { success: false, error: scanResult.error }
    }

    console.log('[MainController] Deep scan complete:', {
        totalFiles: scanResult.data.totalFiles,
        filesWithIssues: scanResult.data.filesWithIssues,
        totalMissing: scanResult.data.totalMissing,
        totalOverwrite: scanResult.data.totalOverwrite
    })

    return {
        success: true,
        data: {
            projectName: validation.projectInfo.name,
            framework: validation.projectInfo.framework,
            ...scanResult.data
        }
    }
}

/**
 * Handle getting Vue files list
 */
export async function handleGetVueFiles(event, folderPath) {
    const files = await FileAdapter.getVueFiles(folderPath)
    return files
}

/**
 * Handle generation preview request
 * Returns file content with injected test IDs (in-memory, no file write)
 */
export async function handleGetGenerationPreview(event, projectPath, relativePath, missingItems) {
    console.log('[MainController] Generating preview for:', relativePath)

    // Use resolvePath for robust path handling (handles root directory files)
    const absolutePath = FileAdapter.resolvePath(projectPath, relativePath)
    console.log('[MainController] Resolved path:', absolutePath)

    const result = FileAdapter.generatePreview(absolutePath, missingItems)

    if (!result.success) {
        console.log('[MainController] Preview generation failed:', result.error)
    }

    return result
}

/**
 * Handle applying changes to files
 * @param {Object} event - IPC event
 * @param {string} projectPath - Project root path
 * @param {Array} changes - Array of { filePath, newContent, changeDetails }
 * @returns {Object} - Aggregated result with categorized changes
 */
export async function handleApplyChanges(event, projectPath, changes) {
    console.log('[MainController] Applying changes to', changes.length, 'files')

    const results = []
    const aggregatedReport = {
        generated: [],
        overwritten: []
    }

    for (const change of changes) {
        // Use resolvePath for robust path handling (handles root directory files)
        const absolutePath = FileAdapter.resolvePath(projectPath, change.filePath)

        // Diagnostic: Log changeDetails received
        const details = change.changeDetails || []
        console.log(`[MainController] File: ${change.filePath}, changeDetails count: ${details.length}`)
        if (details.length > 0) {
            console.log(`[MainController] First changeDetail:`, JSON.stringify(details[0]))
        }

        const result = FileAdapter.applyChanges(
            absolutePath,
            change.newContent,
            details
        )

        results.push({
            filePath: change.filePath,
            success: result.success,
            error: result.error
        })

        // Aggregate report data
        if (result.success && result.appliedChanges) {
            aggregatedReport.generated.push(...result.appliedChanges.generated)
            aggregatedReport.overwritten.push(...result.appliedChanges.overwritten)
        }
    }

    const successCount = results.filter(r => r.success).length
    console.log('[MainController] Applied', successCount, '/', changes.length, 'changes')
    console.log('[MainController] Report:', {
        generated: aggregatedReport.generated.length,
        overwritten: aggregatedReport.overwritten.length
    })

    return {
        success: successCount === changes.length,
        results,
        report: aggregatedReport
    }
}

/**
 * Handle generating export data
 * @param {Object} event - IPC event
 * @param {Object} reportData - Report data { generated: [], overwritten: [] }
 * @param {string} format - 'csv' or 'txt'
 * @returns {string} - Formatted export content
 */
export function handleGenerateExport(event, reportData, format) {
    console.log('[MainController] Generating export, format:', format)
    return FileAdapter.generateExportData(reportData, format)
}

/**
 * Handle saving export file
 * @param {Object} event - IPC event
 * @param {string} content - File content to save
 * @param {string} defaultName - Default file name
 * @param {string} format - File format extension
 * @returns {Object} - { success, filePath }
 */
export async function handleExportFile(event, content, defaultName, format) {
    console.log('[MainController] Exporting file:', defaultName)

    const filters = {
        csv: { name: 'CSV Files', extensions: ['csv'] },
        txt: { name: 'Text Files', extensions: ['txt'] },
        json: { name: 'JSON Files', extensions: ['json'] }
    }

    const result = await dialog.showSaveDialog({
        title: 'Export Report',
        defaultPath: defaultName,
        filters: [filters[format] || filters.txt]
    })

    if (result.canceled || !result.filePath) {
        return { success: false, canceled: true }
    }

    try {
        const fs = await import('node:fs')
        fs.writeFileSync(result.filePath, content, 'utf-8')
        console.log('[MainController] Export saved to:', result.filePath)
        return { success: true, filePath: result.filePath }
    } catch (error) {
        console.error('[MainController] Export error:', error)
        return { success: false, error: error.message }
    }
}
