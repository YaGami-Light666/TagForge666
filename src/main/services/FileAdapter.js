/**
 * FileAdapter - Infrastructure Layer
 * Handles file system operations and Vue template AST parsing
 */
import fs from 'node:fs'
import path from 'node:path'
import fg from 'fast-glob'
import { parse as parseSFC } from '@vue/compiler-sfc'
import MagicString from 'magic-string'

// Interactive elements that should have data-testid
const INTERACTIVE_TAGS = ['button', 'input', 'select', 'textarea', 'a']

// Form input tags
const FORM_INPUT_TAGS = ['input', 'select', 'textarea']

// Text content tags
const TEXT_CONTENT_TAGS = ['button', 'a', 'label']

// Container tags
const CONTAINER_TAGS = ['div', 'form', 'section', 'article', 'nav', 'header', 'footer', 'main', 'aside', 'span']

/**
 * Resolve file path to absolute path
 * Handles: absolute paths, relative paths, and root directory files
 * @param {string} projectPath - Project root directory
 * @param {string} filePath - File path (relative or absolute)
 * @returns {string} - Absolute path to the file
 */
export function resolvePath(projectPath, filePath) {
    if (!filePath) {
        console.warn('[FileAdapter] resolvePath: filePath is empty')
        return projectPath
    }

    // If filePath is already absolute, use it directly
    if (path.isAbsolute(filePath)) {
        return filePath
    }

    // If filePath contains the projectPath, extract and rebuild
    if (filePath.includes(projectPath)) {
        return filePath
    }

    // Handle root directory files (no slashes in path)
    // path.join handles this correctly, but let's be explicit
    const resolved = path.join(projectPath, filePath)

    console.log(`[FileAdapter] resolvePath: "${filePath}" -> "${resolved}"`)
    return resolved
}

/**
 * Check if the given folder is a valid project directory
 */
export async function checkProject(folderPath) {
    try {
        if (!fs.existsSync(folderPath)) {
            return { isValid: false, message: 'Path does not exist' }
        }

        const stats = fs.statSync(folderPath)
        if (!stats.isDirectory()) {
            return { isValid: false, message: 'Path is not a directory' }
        }

        const packageJsonPath = path.join(folderPath, 'package.json')
        if (!fs.existsSync(packageJsonPath)) {
            return { isValid: false, message: 'No package.json found' }
        }

        const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf-8'))
        const dependencies = { ...packageJson.dependencies, ...packageJson.devDependencies }
        const isVue = 'vue' in dependencies
        const framework = isVue ? 'Vue.js' : 'Unknown'

        const vueFiles = await fg('**/*.vue', {
            cwd: folderPath,
            ignore: ['node_modules/**', 'dist/**', '.git/**']
        })

        return {
            isValid: true,
            message: 'Project validated successfully',
            projectInfo: {
                name: packageJson.name || 'Unknown',
                framework,
                vueFileCount: vueFiles.length,
                hasVue: isVue
            }
        }
    } catch (error) {
        return { isValid: false, message: `Error: ${error.message}` }
    }
}

/**
 * Get all Vue files in a project
 */
export async function getVueFiles(folderPath) {
    const files = await fg('**/*.vue', {
        cwd: folderPath,
        absolute: true,
        ignore: ['node_modules/**', 'dist/**', '.git/**']
    })
    return files
}

/**
 * Read file content
 */
export function readFile(filePath) {
    return fs.readFileSync(filePath, 'utf-8')
}

/**
 * Write file content
 */
export function writeFile(filePath, content) {
    fs.writeFileSync(filePath, content, 'utf-8')
}

/**
 * Get static attribute value from node
 */
function getStaticAttr(node, attrName) {
    if (!node.props) return null

    for (const prop of node.props) {
        if (prop.type === 6 && prop.name === attrName) {
            return prop.value?.content || ''
        }
    }
    return null
}

/**
 * Get dynamic attribute or directive value from node
 */
function getDynamicAttr(node, attrName) {
    if (!node.props) return null

    for (const prop of node.props) {
        if (prop.type === 7) {
            if (prop.name === 'bind' && prop.arg?.content === attrName) {
                return prop.exp?.content || null
            }
            if (prop.name === 'model' && attrName === 'v-model') {
                return prop.exp?.content || null
            }
        }
    }
    return null
}

/**
 * Get event handler name from node
 */
function getEventHandler(node, eventName) {
    if (!node.props) return null

    for (const prop of node.props) {
        if (prop.type === 7 && prop.name === 'on') {
            if (prop.arg?.content === eventName) {
                return prop.exp?.content || null
            }
        }
    }
    return null
}

/**
 * Extract direct text content (first level only)
 */
function extractDirectText(node) {
    if (!node.children || node.children.length === 0) {
        return ''
    }

    let text = ''
    for (const child of node.children) {
        if (child.type === 2) {
            text += child.content.trim()
        } else if (child.type === 5) {
            const expr = child.content?.content || ''
            text += `{{ ${expr} }}`
        } else if (child.type === 1) {
            break
        }
    }
    return text.trim().substring(0, 50)
}

/**
 * Extract metadata for form input elements
 * Priority: name > v-model > placeholder > id > event handler > type > class
 */
function extractFormInputMetadata(node) {
    // 1. Name attribute (strongest semantic signal for inputs)
    const name = getStaticAttr(node, 'name')
    if (name) return `name="${name}"`

    // 2. v-model binding
    const vModel = getDynamicAttr(node, 'v-model')
    if (vModel) return `v-model="${vModel}"`

    // 3. Placeholder text
    const placeholder = getStaticAttr(node, 'placeholder')
    if (placeholder) return `placeholder="${placeholder}"`

    // 4. ID attribute
    const id = getStaticAttr(node, 'id')
    if (id) return `id="${id}"`

    // 5. Event handlers (e.g., @input, @change)
    const inputHandler = getEventHandler(node, 'input')
    if (inputHandler) return `@input="${inputHandler}"`

    const changeHandler = getEventHandler(node, 'change')
    if (changeHandler) return `@change="${changeHandler}"`

    // 6. Type attribute
    const type = getStaticAttr(node, 'type')
    if (type && type !== 'text') return `type="${type}"`

    // 7. Class as fallback
    const classAttr = getStaticAttr(node, 'class')
    if (classAttr) {
        const firstClass = classAttr.split(/\s+/)[0]
        if (firstClass) return `.${firstClass}`
    }

    return ''
}

/**
 * Extract metadata for text content elements (buttons, links, labels)
 * Priority: text > event handler > aria-label > title
 */
function extractTextContentMetadata(node) {
    // 1. Direct text content (highest priority for buttons/links)
    const text = extractDirectText(node)
    if (text) return text

    // 2. Event handlers (semantic signal: @click="saveItem" -> "save-item")
    const clickHandler = getEventHandler(node, 'click')
    if (clickHandler) return `@click="${clickHandler}"`

    const submitHandler = getEventHandler(node, 'submit')
    if (submitHandler) return `@submit="${submitHandler}"`

    // 3. ARIA and accessibility attributes
    const ariaLabel = getStaticAttr(node, 'aria-label')
    if (ariaLabel) return `aria-label="${ariaLabel}"`

    const title = getStaticAttr(node, 'title')
    if (title) return `title="${title}"`

    // 4. Class as fallback
    const classAttr = getStaticAttr(node, 'class')
    if (classAttr) {
        const firstClass = classAttr.split(/\s+/)[0]
        if (firstClass && !firstClass.startsWith('is-') && !firstClass.startsWith('has-')) {
            return `.${firstClass}`
        }
    }

    return ''
}

/**
 * Extract metadata for container elements
 */
function extractContainerMetadata(node) {
    const classAttr = getStaticAttr(node, 'class')
    if (classAttr) {
        const firstClass = classAttr.split(/\s+/)[0]
        if (firstClass) return `.${firstClass}`
    }

    const id = getStaticAttr(node, 'id')
    if (id) return `#${id}`

    const clickHandler = getEventHandler(node, 'click')
    if (clickHandler) return `@click="${clickHandler}"`

    const submitHandler = getEventHandler(node, 'submit')
    if (submitHandler) return `@submit="${submitHandler}"`

    return ''
}

/**
 * Smart metadata extraction based on tag type
 */
function extractElementMetadata(node) {
    const tagName = node.tag?.toLowerCase() || ''

    if (FORM_INPUT_TAGS.includes(tagName)) {
        return extractFormInputMetadata(node)
    }

    if (TEXT_CONTENT_TAGS.includes(tagName)) {
        return extractTextContentMetadata(node)
    }

    if (CONTAINER_TAGS.includes(tagName)) {
        return extractContainerMetadata(node)
    }

    const text = extractDirectText(node)
    if (text) return text

    const classAttr = getStaticAttr(node, 'class')
    if (classAttr) {
        const firstClass = classAttr.split(/\s+/)[0]
        if (firstClass) return `.${firstClass}`
    }

    return ''
}

/**
 * Get data-testid attribute value from node
 * Returns the value if exists, null otherwise
 */
function getDataTestIdValue(node) {
    if (!node.props || node.props.length === 0) {
        return null
    }

    for (const prop of node.props) {
        // Static attribute: data-testid="value"
        if (prop.type === 6 && prop.name === 'data-testid') {
            return prop.value?.content || ''
        }
        // Dynamic binding: :data-testid="value"
        if (prop.type === 7 && prop.name === 'bind' && prop.arg?.content === 'data-testid') {
            return prop.exp?.content || ''
        }
    }
    return null
}

/**
 * Check if node has interactive event bindings
 */
function hasInteractiveEvent(node) {
    if (!node.props || node.props.length === 0) {
        return false
    }

    return node.props.some(prop => {
        if (prop.type === 7 && prop.name === 'on') {
            const eventName = prop.arg?.content
            return eventName === 'click' || eventName === 'submit'
        }
        return false
    })
}

/**
 * Recursively traverse AST and find elements needing data-testid
 * @param {Object} node - AST node
 * @param {Array} results - Results array to push to
 * @param {string} filePath - Relative file path
 * @param {string} fileName - File name
 * @param {Object} config - Configuration object { incremental: boolean }
 * @param {Set} registry - Global ID registry for conflict detection
 */
function traverseAST(node, results, filePath, fileName, config = { incremental: true }, registry = null) {
    if (!node) return

    if (node.type === 1) {
        const tagName = node.tag?.toLowerCase()
        const isInteractiveTag = INTERACTIVE_TAGS.includes(tagName)
        const hasClickEvent = hasInteractiveEvent(node)

        if (isInteractiveTag || hasClickEvent) {
            const existingTestId = getDataTestIdValue(node)
            const hasId = existingTestId !== null

            // Decision logic:
            // - If element has NO ID -> always capture (status: 'missing')
            // - If element HAS ID AND config.incremental is true -> skip
            // - If element HAS ID AND config.incremental is false -> capture (status: 'overwrite')
            const shouldCapture = !hasId || !config.incremental

            if (shouldCapture) {
                const itemData = {
                    filePath,
                    fileName,
                    line: node.loc?.start?.line || 0,
                    column: node.loc?.start?.column || 0,
                    offset: node.loc?.start?.offset || 0,
                    tag: tagName,
                    content: extractElementMetadata(node),
                    hasId,
                    existingId: hasId ? existingTestId : null,
                    status: hasId ? 'overwrite' : 'missing',
                    reason: hasClickEvent ? 'has-click-event' : 'interactive-element'
                }

                // Pre-generate unique ID and store it (for global uniqueness)
                itemData.generatedId = generateTestId(itemData, registry)

                results.push(itemData)
            }
        }
    }

    if (node.children && Array.isArray(node.children)) {
        for (const child of node.children) {
            traverseAST(child, results, filePath, fileName, config, registry)
        }
    }
}

/**
 * Parse a single Vue file and find elements needing data-testid
 * @param {string} absolutePath - Absolute file path
 * @param {string} relativePath - Relative file path
 * @param {Object} config - Configuration object { incremental: boolean }
 * @param {Set} registry - Global ID registry for conflict detection
 */
function analyzeVueFile(absolutePath, relativePath, config = { incremental: true }, registry = null) {
    const results = []

    try {
        const content = fs.readFileSync(absolutePath, 'utf-8')
        const fileName = path.basename(absolutePath)

        const { descriptor, errors } = parseSFC(content, {
            filename: fileName,
            sourceMap: false
        })

        if (errors && errors.length > 0) {
            console.warn(`[FileAdapter] Parse errors in ${relativePath}:`, errors)
            return results
        }

        if (descriptor.template && descriptor.template.ast) {
            traverseAST(descriptor.template.ast, results, relativePath, fileName, config, registry)
        }

    } catch (error) {
        console.error(`[FileAdapter] Error analyzing ${relativePath}:`, error.message)
    }

    return results
}

/**
 * Deep scan a project for Vue files needing data-testid
 * @param {string} folderPath - Project folder path
 * @param {Object} config - Configuration object { incremental: boolean }
 */
export async function scanProjectFiles(folderPath, config = { incremental: true }) {
    // Ensure config has a valid incremental property
    const effectiveConfig = {
        incremental: config?.incremental !== false  // Default to true unless explicitly false
    }
    console.log('[FileAdapter] Starting deep scan:', folderPath)
    console.log('[FileAdapter] Received config:', JSON.stringify(config))
    console.log('[FileAdapter] Effective incremental:', effectiveConfig.incremental)

    try {
        const vueFiles = await fg('**/*.vue', {
            cwd: folderPath,
            absolute: true,
            ignore: ['node_modules/**', 'dist/**', '.git/**', '**/node_modules/**']
        })

        console.log(`[FileAdapter] Found ${vueFiles.length} Vue files`)

        const allResults = []
        const filesSummary = []

        // Initialize global ID registry for conflict detection
        const globalRegistry = new Set()
        console.log('[FileAdapter] Initialized global ID registry')

        for (const absolutePath of vueFiles) {
            const relativePath = path.relative(folderPath, absolutePath)
            const fileName = path.basename(absolutePath)

            const fileResults = analyzeVueFile(absolutePath, relativePath, effectiveConfig, globalRegistry)

            if (fileResults.length > 0) {
                allResults.push(...fileResults)

                // Count by status
                const missingCount = fileResults.filter(r => r.status === 'missing').length
                const overwriteCount = fileResults.filter(r => r.status === 'overwrite').length

                filesSummary.push({
                    fileName,
                    filePath: relativePath,
                    missingCount,
                    overwriteCount,
                    totalCount: fileResults.length,
                    // CRITICAL FIX: Include detailed items so frontend can use them
                    items: fileResults
                })
            }
        }

        const totalMissing = allResults.filter(r => r.status === 'missing').length
        const totalOverwrite = allResults.filter(r => r.status === 'overwrite').length

        console.log(`[FileAdapter] Scan complete. Missing: ${totalMissing}, Overwrite: ${totalOverwrite}`)

        return {
            success: true,
            data: {
                totalFiles: vueFiles.length,
                filesWithIssues: filesSummary.length,
                totalMissing,
                totalOverwrite,
                totalItems: allResults.length,
                results: allResults,
                filesSummary
            }
        }

    } catch (error) {
        console.error('[FileAdapter] Deep scan error:', error)
        return {
            success: false,
            error: error.message
        }
    }
}

/**
 * Generate a test ID from element metadata
 * Produces clean, kebab-case IDs
 * @param {Object} item - Element item with tag, content, line
 * @param {Set} registry - Global registry to check for conflicts (optional)
 */
function generateTestId(item, registry = null) {
    const tag = item.tag
    let base = ''

    if (item.content) {
        let raw = item.content

        // Extract value from attribute format: name="value", v-model="value", @click="handler"
        // Pattern: key="value" or key='value'
        const attrMatch = raw.match(/^(?:name|v-model|placeholder|id|type|aria-label|title|@click|@submit)[:=]["']?([^"']+)["']?$/i)
        if (attrMatch) {
            raw = attrMatch[1]
        }

        // Handle .class format: .form-container -> form-container
        if (raw.startsWith('.')) {
            raw = raw.substring(1)
        }

        // Handle #id format: #submit-btn -> submit-btn
        if (raw.startsWith('#')) {
            raw = raw.substring(1)
        }

        // Handle Vue interpolation: {{ text }} -> text
        raw = raw.replace(/\{\{\s*([^}]+)\s*\}\}/g, '$1')

        // Handle object path: user.email -> user-email
        raw = raw.replace(/\./g, '-')

        // Handle camelCase to kebab-case: onSubmit -> on-submit
        raw = raw.replace(/([a-z])([A-Z])/g, '$1-$2')

        // Clean up: remove special chars, convert to lowercase, collapse spaces
        base = raw
            .replace(/[^a-zA-Z0-9\s-]/g, '')
            .trim()
            .toLowerCase()
            .replace(/\s+/g, '-')
            .replace(/-+/g, '-')      // Collapse multiple dashes
            .replace(/^-|-$/g, '')    // Trim leading/trailing dashes
            .substring(0, 30)
    }

    if (!base) {
        base = `line-${item.line}`
    }

    let finalId = `${tag}-${base}`

    // Global conflict detection and resolution
    if (registry) {
        if (registry.has(finalId)) {
            let suffix = 1
            while (registry.has(`${finalId}-${suffix}`)) {
                suffix++
            }
            finalId = `${finalId}-${suffix}`
            console.log(`[FileAdapter] Conflict resolved: ${tag}-${base} -> ${finalId}`)
        }
        registry.add(finalId)
    }

    return finalId
}

/**
 * Generate preview for a single file with injected test IDs (in-memory, no file write)
 * @param {string} absolutePath - Absolute path to the file
 * @param {Array} missingItems - Array of items to inject (must have line, column, tag, content)
 * @returns {Object} - { originalContent, previewContent, modifiedLines, changes }
 */
export function generatePreview(absolutePath, missingItems) {
    try {
        const originalContent = fs.readFileSync(absolutePath, 'utf-8')
        // FIX: Use regex split to correctly handle CRLF (\r\n) and LF (\n)
        const lines = originalContent.split(/\r?\n/)
        const modifiedLines = []
        const changes = []

        // Sort items by line number (descending) to avoid offset issues
        const sortedItems = [...missingItems].sort((a, b) => b.line - a.line)

        for (const item of sortedItems) {
            const lineIndex = item.line - 1
            if (lineIndex < 0 || lineIndex >= lines.length) continue

            const line = lines[lineIndex]
            // Use pre-generated ID if available (for global uniqueness), otherwise generate
            const testId = item.generatedId || generateTestId(item)
            let newLine = line
            let processed = false

            // Check if this is an overwrite operation
            const isOverwrite = item.status === 'overwrite' || item.existingId

            if (isOverwrite) {
                // OVERWRITE MODE: Replace existing data-testid value
                // Match data-testid="..." or data-testid='...' or :data-testid="..."
                const testIdRegex = /(:?data-testid)=["']([^"']*)["']/
                const match = line.match(testIdRegex)

                if (match) {
                    const prefix = match[1] // 'data-testid' or ':data-testid'
                    newLine = line.replace(testIdRegex, `${prefix}="${testId}"`)
                    processed = true
                    console.log(`[FileAdapter] Replacing testid on line ${item.line}: ${match[2]} -> ${testId}`)
                } else {
                    console.warn(`[FileAdapter] Overwrite item on line ${item.line} but no existing data-testid found`)
                }
            } else {
                // INSERT MODE: Add new data-testid attribute
                // Safety check: Skip if line already has data-testid (shouldn't happen for missing items)
                if (line.includes('data-testid=') || line.includes('data-testid =')) {
                    console.log(`[FileAdapter] Skipping line ${item.line}: already has data-testid`)
                    continue
                }

                // Find the tag opening and inject data-testid after the tag name
                // FIX: Use word boundary \b to match multi-line tags (e.g., <input\n)
                const tagRegex = new RegExp(`<${item.tag}\\b`, 'i')
                const match = line.match(tagRegex)

                if (match) {
                    // Calculate insertion position: after the tag name
                    const tagEndPos = match.index + match[0].length
                    const before = line.substring(0, tagEndPos)
                    const after = line.substring(tagEndPos)

                    // Check if after part starts with space, >, or /
                    // If not (multi-line tag), just append the attribute
                    if (after.length === 0 || /^[\s>\/]/.test(after)) {
                        // Normal case: insert space + data-testid
                        newLine = `${before} data-testid="${testId}"${after}`
                    } else {
                        // Edge case: insert with proper spacing
                        newLine = `${before} data-testid="${testId}" ${after}`
                    }
                    processed = true
                    console.log(`[FileAdapter] Injecting testid on line ${item.line}: ${testId}`)
                } else {
                    console.warn(`[FileAdapter] Tag <${item.tag}> not found on line ${item.line}: "${line.substring(0, 50)}..."`)
                }
            }

            if (processed) {
                lines[lineIndex] = newLine
                modifiedLines.push(item.line)
                changes.push({
                    line: item.line,
                    tag: item.tag,
                    testId,
                    originalLine: line,
                    newLine,
                    isOverwrite: !!isOverwrite,
                    previousId: item.existingId || null
                })
            }
        }

        const previewContent = lines.join('\n')

        return {
            success: true,
            data: {
                originalContent,
                previewContent,
                modifiedLines: modifiedLines.sort((a, b) => a - b),
                changes
            }
        }
    } catch (error) {
        console.error('[FileAdapter] Generate preview error:', error)
        return {
            success: false,
            error: error.message
        }
    }
}

/**
 * Apply changes to a file using MagicString for precise edits
 * @param {string} absolutePath - Absolute path to the file
 * @param {string} newContent - New file content (fallback if MagicString fails)
 * @param {Array} changeDetails - Array of change details { line, tag, testId, isOverwrite, previousId }
 * @returns {Object} - { success, appliedChanges: { generated: [], overwritten: [] } }
 */
export function applyChanges(absolutePath, newContent, changeDetails = []) {
    console.log(`[FileAdapter] applyChanges called for: ${path.basename(absolutePath)}`)
    console.log(`[FileAdapter] changeDetails count: ${changeDetails.length}`)

    const generated = []
    const overwritten = []

    try {
        // If no change details, just write the newContent directly (fallback mode)
        if (!changeDetails || changeDetails.length === 0) {
            console.log('[FileAdapter] No changeDetails, using fallback write mode')
            fs.writeFileSync(absolutePath, newContent, 'utf-8')
            return {
                success: true,
                appliedChanges: { generated, overwritten }
            }
        }

        // Check file exists
        if (!fs.existsSync(absolutePath)) {
            console.error(`[FileAdapter] File not found: ${absolutePath}`)
            return { success: false, error: 'File not found' }
        }

        // Read current content and use MagicString
        const source = fs.readFileSync(absolutePath, 'utf-8')
        const s = new MagicString(source)

        // Step 1: DETECT EOL (CRLF or LF)
        const isCRLF = source.includes('\r\n')
        const eolLen = isCRLF ? 2 : 1
        const lines = source.split(/\r?\n/) // Handle CRLF and LF
        let fileHasChanges = false

        console.log(`[FileAdapter] Processing ${changeDetails.length} candidates in ${path.basename(absolutePath)} (EOL: ${isCRLF ? 'CRLF' : 'LF'})`)

        for (const change of changeDetails) {
            const lineIndex = change.line - 1 // Convert 1-based to 0-based

            // Bounds check
            if (lineIndex < 0 || lineIndex >= lines.length) {
                console.warn(`  -> SKIPPED: Line ${change.line} out of bounds (file has ${lines.length} lines)`)
                continue
            }

            const lineContent = lines[lineIndex]

            // Clean tag name (remove < and > if present)
            const cleanTag = (change.tag || '').replace(/[<>]/g, '')
            if (!cleanTag) {
                console.warn(`  -> SKIPPED: Empty tag name`)
                continue
            }

            // Robust tag matching
            const tagRegex = new RegExp(`<${cleanTag}\\b`, 'i')
            if (!tagRegex.test(lineContent)) {
                console.warn(`  -> SKIPPED: Tag <${cleanTag}> not found on line ${change.line}. Content: "${lineContent.substring(0, 60)}..."`)
                continue
            }

            // Step 2: Calculate offset for MagicString with dynamic EOL length
            let startOffset = 0
            for (let i = 0; i < lineIndex; i++) {
                startOffset += lines[i].length + eolLen // Critical: Use dynamic EOL length
            }

            // Find the tag in this line
            const match = tagRegex.exec(lineContent)
            if (!match) continue

            const globalMatchIndex = startOffset + match.index

            // Step 3: Safety check - verify we're pointing to '<'
            if (source.substring(globalMatchIndex, globalMatchIndex + 1) !== '<') {
                console.error(`  -> ERROR: Offset mismatch at ${globalMatchIndex}. Expected '<', found '${source.substring(globalMatchIndex, globalMatchIndex + 1)}'. Skipping line ${change.line}.`)
                continue
            }

            // Find the closing > of the opening tag
            const restOfLine = lineContent.substring(match.index)
            const closingMatch = restOfLine.match(/^[^>]*>/)

            // Determine test ID early for both single-line and multi-line handling
            const newId = change.testId || change.newId || change.id
            if (!newId) {
                console.warn(`  -> SKIPPED: No testId/newId provided for line ${change.line}`)
                continue
            }

            if (!closingMatch) {
                // --- MULTI-LINE TAG FALLBACK ---
                // No closing > found on this line. It's likely: <tag (newline)
                // Inject the ID right after the tag name.

                // Check: prevent duplicate if data-testid is already on this line
                if (lineContent.includes('data-testid=')) {
                    console.warn(`  -> SKIPPED: ID already exists on line ${change.line}`)
                    continue
                }

                const tagName = match[0] // e.g. "<input"
                const insertPos = globalMatchIndex + tagName.length

                // Inject: <input data-testid="xxx"
                s.appendLeft(insertPos, ` data-testid="${newId}"`)

                generated.push({
                    file: absolutePath,
                    line: change.line,
                    tag: cleanTag,
                    testId: newId,
                    previousId: null
                })
                fileHasChanges = true
                console.log(`  -> GENERATE (Multi-line): Line ${change.line} injected "${newId}"`)
                continue
            }

            const fullTagString = closingMatch[0] // e.g., <div class="foo">
            const globalEndIndex = globalMatchIndex + fullTagString.length

            // Check for existing data-testid
            const testIdRegex = /(:?data-testid)=["']([^"']*)["']/
            const hasExisting = testIdRegex.test(fullTagString)

            let newTagString = ''
            // newId already declared above for multi-line handling

            if (change.isOverwrite && hasExisting) {
                // Overwrite mode: replace existing data-testid value
                newTagString = fullTagString.replace(testIdRegex, `data-testid="${newId}"`)
                s.overwrite(globalMatchIndex, globalEndIndex, newTagString)
                overwritten.push({
                    file: absolutePath,
                    line: change.line,
                    tag: cleanTag,
                    testId: newId,
                    previousId: change.previousId || null
                })
                fileHasChanges = true
                console.log(`  -> OVERWRITE: Line ${change.line} updated to "${newId}"`)
            } else if (!hasExisting) {
                // Insert mode: add new data-testid before closing >
                // Handle self-closing tags />
                if (fullTagString.endsWith('/>')) {
                    newTagString = fullTagString.replace(/\/>$/, ` data-testid="${newId}" />`)
                } else {
                    newTagString = fullTagString.replace(/>$/, ` data-testid="${newId}">`)
                }
                s.overwrite(globalMatchIndex, globalEndIndex, newTagString)
                generated.push({
                    file: absolutePath,
                    line: change.line,
                    tag: cleanTag,
                    testId: newId,
                    previousId: null
                })
                fileHasChanges = true
                console.log(`  -> GENERATE: Line ${change.line} injected "${newId}"`)
            } else {
                console.log(`  -> SKIPPED: ID already exists and not in overwrite mode (line ${change.line})`)
            }
        }

        // Write to disk if changes were made
        if (fileHasChanges) {
            fs.writeFileSync(absolutePath, s.toString(), 'utf-8')
            console.log(`[FileAdapter] Saved changes to ${path.basename(absolutePath)}`)
        } else {
            console.log(`[FileAdapter] No changes applied to ${path.basename(absolutePath)}`)
        }

        console.log(`[FileAdapter] Result: ${generated.length} generated, ${overwritten.length} overwritten`)

        return {
            success: true,
            appliedChanges: { generated, overwritten }
        }
    } catch (error) {
        console.error('[FileAdapter] Apply changes error:', error)
        return { success: false, error: error.message }
    }
}

/**
 * Generate export data in specified format
 * @param {Object} reportData - Report data { generated: [], overwritten: [] }
 * @param {string} format - 'csv' or 'txt'
 * @returns {string} - Formatted export content
 */
export function generateExportData(reportData, format = 'csv') {
    // Flatten the arrays with status field
    const generated = (reportData.generated || []).map(item => ({ ...item, status: 'Generated' }))
    const overwritten = (reportData.overwritten || []).map(item => ({ ...item, status: 'Overwritten' }))
    const allItems = [...generated, ...overwritten]

    console.log(`[FileAdapter] Exporting ${allItems.length} items (Gen: ${generated.length}, Over: ${overwritten.length})`)

    // Helper function to get file name safely (handles root directory files)
    function getFileName(item) {
        // Try multiple fields for robustness
        const filePath = item.file || item.filePath || ''
        if (!filePath) return 'unknown'

        // Handle both Unix and Windows separators
        const parts = filePath.split(/[/\\]/)
        return parts[parts.length - 1] || filePath
    }

    // Helper to escape CSV values
    function escapeCSV(val) {
        if (val === null || val === undefined) return ''
        const str = String(val)
        // Escape quotes and wrap in quotes if contains special chars
        if (str.includes('"') || str.includes(',') || str.includes('\n')) {
            return `"${str.replace(/"/g, '""')}"`
        }
        return str
    }

    if (format === 'csv') {
        // CSV format with headers
        const headers = 'File,Line,Tag,Status,New ID,Previous ID'
        const rows = allItems.map(item => {
            const file = escapeCSV(getFileName(item))
            const line = item.line || 0
            const tag = escapeCSV(item.tag || '')
            const status = item.status
            const newId = escapeCSV(item.testId || item.newId || item.id || '')
            const prevId = escapeCSV(item.previousId || item.existingId || '')

            return `${file},${line},${tag},${status},${newId},${prevId}`
        })
        return [headers, ...rows].join('\n')
    }

    if (format === 'txt') {
        // Human-readable text format
        const lines = []
        const timestamp = new Date().toISOString().replace('T', ' ').substring(0, 19)

        lines.push('='.repeat(60))
        lines.push('TagForge - Test ID Generation Report')
        lines.push(`Generated at: ${timestamp}`)
        lines.push('='.repeat(60))
        lines.push('')

        // Summary
        lines.push('📊 SUMMARY')
        lines.push('-'.repeat(40))
        lines.push(`  New IDs Generated:    ${generated.length}`)
        lines.push(`  IDs Overwritten:      ${overwritten.length}`)
        lines.push(`  Total Changes:        ${allItems.length}`)
        lines.push('')

        // Details - Generated
        if (generated.length > 0) {
            lines.push('✨ NEW IDs GENERATED')
            lines.push('-'.repeat(40))
            for (const item of generated) {
                const file = getFileName(item)
                const testId = item.testId || item.newId || item.id || '???'
                lines.push(`  [${file}:${item.line}] <${item.tag}> → ${testId}`)
            }
            lines.push('')
        }

        // Details - Overwritten
        if (overwritten.length > 0) {
            lines.push('🔄 IDs OVERWRITTEN')
            lines.push('-'.repeat(40))
            for (const item of overwritten) {
                const file = getFileName(item)
                const prev = item.previousId || item.existingId || '(empty)'
                const testId = item.testId || item.newId || item.id || '???'
                lines.push(`  [${file}:${item.line}] <${item.tag}> ${prev} → ${testId}`)
            }
            lines.push('')
        }

        lines.push('='.repeat(60))
        lines.push('End of Report')

        return lines.join('\n')
    }

    // Default: JSON
    return JSON.stringify(reportData, null, 2)
}
