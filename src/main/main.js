/**
 * Electron Main Process
 * Entry point for the TagForge desktop application
 */
import { app, BrowserWindow, ipcMain } from 'electron'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

// Import controllers
import * as MainController from './controllers/MainController.js'

// Import config manager
import * as ConfigManager from './services/ConfigManager.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

function createWindow() {
    const mainWindow = new BrowserWindow({
        width: 1200,
        height: 800,
        minWidth: 900,
        minHeight: 600,
        webPreferences: {
            preload: path.join(__dirname, '../preload/index.js'),
            nodeIntegration: false,
            contextIsolation: true
        },
        titleBarStyle: 'hiddenInset',
        show: false
    })

    mainWindow.once('ready-to-show', () => {
        mainWindow.show()
    })

    if (process.env.NODE_ENV !== 'production') {
        mainWindow.loadURL('http://localhost:5173')
        mainWindow.webContents.openDevTools()
    } else {
        mainWindow.loadFile(path.join(__dirname, '../../dist/index.html'))
    }
}

// Register IPC handlers
function setupIpcHandlers() {
    // Handle folder selection dialog
    ipcMain.handle('dialog:openFolder', MainController.handleSelectFolder)

    // Handle project validation
    ipcMain.handle('scan-project', MainController.handleScanProject)

    // Handle deep scan (AST analysis)
    ipcMain.handle('deep-scan', MainController.handleDeepScan)

    // Handle getting Vue files list
    ipcMain.handle('get-vue-files', MainController.handleGetVueFiles)

    // Handle generation preview
    ipcMain.handle('get-generation-preview', MainController.handleGetGenerationPreview)

    // Handle applying changes
    ipcMain.handle('apply-changes', MainController.handleApplyChanges)

    // Handle generating export data
    ipcMain.handle('generate-export', MainController.handleGenerateExport)

    // Handle saving export file
    ipcMain.handle('export-file', MainController.handleExportFile)

    // Session persistence: Get session (path + state)
    ipcMain.handle('get-session', () => {
        return ConfigManager.getSession()
    })

    // Session persistence: Save session (path + state + strategy)
    ipcMain.handle('save-session', (event, projectPath, sessionState, strategy) => {
        ConfigManager.saveSession(projectPath, sessionState, strategy)
        return { success: true }
    })

    // Session persistence: Clear session (after workflow completion)
    ipcMain.handle('clear-session', () => {
        ConfigManager.clearSession()
        return { success: true }
    })

    // Legacy compatibility
    ipcMain.handle('get-last-project', () => {
        return ConfigManager.getLastProject()
    })

    ipcMain.handle('save-last-project', (event, projectPath) => {
        ConfigManager.saveLastProject(projectPath)
        return { success: true }
    })

    console.log('[Main] IPC handlers registered')
}

app.whenReady().then(() => {
    setupIpcHandlers()
    createWindow()

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow()
        }
    })
})

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit()
    }
})
