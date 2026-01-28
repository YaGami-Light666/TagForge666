/**
 * ConfigManager - 配置持久化管理
 * 支持会话状态持久化 (IDLE/READY/PREVIEW)
 */
import { app } from 'electron'
import fs from 'fs'
import path from 'path'

// 配置文件路径
const getConfigPath = () => path.join(app.getPath('userData'), 'config.json')

// 会话状态常量
export const SESSION_STATES = {
    IDLE: 'IDLE',       // 初始状态，显示拖放页面
    READY: 'READY',     // 已选择项目，显示策略选择页面
    PREVIEW: 'PREVIEW'  // 已扫描，显示预览页面
}

/**
 * 加载配置
 */
export function loadConfig() {
    try {
        const configPath = getConfigPath()
        if (fs.existsSync(configPath)) {
            const content = fs.readFileSync(configPath, 'utf-8')
            return JSON.parse(content)
        }
    } catch (error) {
        console.error('[ConfigManager] Error loading config:', error.message)
    }
    return {}
}

/**
 * 保存配置
 */
export function saveConfig(config) {
    try {
        const configPath = getConfigPath()
        fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf-8')
        console.log('[ConfigManager] Config saved')
    } catch (error) {
        console.error('[ConfigManager] Error saving config:', error.message)
    }
}

/**
 * 获取会话数据
 * @returns {{ projectPath: string|null, sessionState: string, strategy: string }}
 */
export function getSession() {
    const config = loadConfig()
    return {
        projectPath: config.lastProjectPath || null,
        sessionState: config.sessionState || SESSION_STATES.IDLE,
        strategy: config.sessionStrategy || 'incremental'
    }
}

/**
 * 保存会话数据
 * @param {string} projectPath - 项目路径
 * @param {string} sessionState - 会话状态
 * @param {string} strategy - 扫描策略 ('incremental' | 'full')
 */
export function saveSession(projectPath, sessionState = SESSION_STATES.READY, strategy = null) {
    const config = loadConfig()
    config.lastProjectPath = projectPath
    config.sessionState = sessionState
    if (strategy !== null) {
        config.sessionStrategy = strategy
    }
    saveConfig(config)
    console.log('[ConfigManager] Session saved:', { projectPath, sessionState, strategy })
}

/**
 * 清除会话（完成工作流后调用）
 */
export function clearSession() {
    const config = loadConfig()
    delete config.lastProjectPath
    config.sessionState = SESSION_STATES.IDLE
    saveConfig(config)
    console.log('[ConfigManager] Session cleared')
}

// 保持向后兼容
export function getLastProject() {
    return getSession().projectPath
}

export function saveLastProject(projectPath) {
    saveSession(projectPath, SESSION_STATES.READY)
}
