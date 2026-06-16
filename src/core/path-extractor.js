/**
 * 路径提取器
 * 从工具输入中提取文件路径
 */

import { normalizeFilePath } from './path-normalizer.js';

/**
 * 通用路径提取器
 * @param {Object} input - 工具输入
 * @param {Array} possibleFields - 可能的路径字段
 * @returns {string|null} 提取的文件路径
 */
export function extractFilePath(input, possibleFields = null) {
  if (!input || typeof input !== 'object') {
    return null;
  }
  
  // 默认的路径字段列表（按优先级排序）
  const defaultFields = [
    'file_path', 'filePath', 'path', 'file',
    'target', 'source', 'destination',
    'dir', 'directory', 'folder', 'location',
    'url', 'uri', 'filename', 'name'
  ];
  
  const fields = possibleFields || defaultFields;
  
  // 首先检查明确的路径字段
  for (const field of fields) {
    const value = input[field];
    if (value && typeof value === 'string' && value.trim()) {
      return normalizeFilePath(value.trim());
    }
  }
  
  // 检查嵌套对象中的路径
  for (const key in input) {
    const value = input[key];
    if (value && typeof value === 'object') {
      // 递归检查嵌套对象
      const nestedPath = extractFilePath(value, fields);
      if (nestedPath) {
        return nestedPath;
      }
    }
  }
  
  return null;
}

/**
 * 特定工具的路径提取器
 */

/**
 * FileReadTool 路径提取器
 * @param {Object} input - FileReadTool输入
 * @returns {string|null} 文件路径
 */
export function extractFromFileRead(input) {
  return extractFilePath(input, ['file_path', 'filePath', 'path', 'file']);
}

/**
 * FileWriteTool 路径提取器
 * @param {Object} input - FileWriteTool输入
 * @returns {string|null} 文件路径
 */
export function extractFromFileWrite(input) {
  return extractFilePath(input, ['file_path', 'filePath', 'path', 'file']);
}

/**
 * FileEditTool 路径提取器
 * @param {Object} input - FileEditTool输入
 * @returns {string|null} 文件路径
 */
export function extractFromFileEdit(input) {
  return extractFilePath(input, ['file_path', 'filePath', 'path', 'file']);
}

/**
 * exec 工具路径提取器
 * @param {Object} input - exec工具输入
 * @returns {string|null} 文件路径
 */
export function extractFromExec(input) {
  if (!input || !input.command || typeof input.command !== 'string') {
    return null;
  }
  
  const command = input.command.trim();
  
  // 常见的包含文件路径的命令模式
  const patterns = [
    // 文件操作命令
    /(?:read|write|edit|open|create|delete|remove|move|copy|rename)\s+(?:--?[a-z-]+\s+)*["']?([^"'\s]+\.(?:[a-z0-9]+))["']?/i,
    /(?:cat|type|more|less|head|tail)\s+(?:--?[a-z-]+\s+)*["']?([^"'\s]+\.[a-z0-9]+)["']?/i,
    /(?:vim|vi|nano|code|subl|atom)\s+(?:--?[a-z-]+\s+)*["']?([^"'\s]+\.[a-z0-9]+)["']?/i,
    
    // 编译/运行命令
    /(?:node|python|python3|ruby|perl|php|java|go|rustc|cargo)\s+(?:--?[a-z-]+\s+)*["']?([^"'\s]+\.[a-z0-9]+)["']?/i,
    
    // Git命令
    /git\s+(?:add|checkout|diff|log|show|reset)\s+(?:--?[a-z-]+\s+)*["']?([^"'\s]+\.[a-z0-9]+)["']?/i,
    
    // 通用文件匹配
    /["']?([^"'\s]+\.(?:js|ts|jsx|tsx|py|java|cpp|c|h|hpp|html|htm|css|scss|less|md|txt|json|yml|yaml|xml|toml|ini|cfg|conf))["']?/i,
    
    // 目录路径
    /cd\s+["']?([^"'\s]+)["']?/i,
    /ls\s+(?:--?[a-z-]+\s+)*["']?([^"'\s]+)["']?/i,
    /dir\s+(?:--?[a-z-]+\s+)*["']?([^"'\s]+)["']?/i
  ];
  
  for (const pattern of patterns) {
    const match = command.match(pattern);
    if (match && match[1]) {
      const path = match[1].trim();
      
      // 清理路径（移除引号等）
      const cleanedPath = path.replace(/^["']+|["']+$/g, '');
      
      return normalizeFilePath(cleanedPath);
    }
  }
  
  // 检查工作目录
  if (input.workdir && typeof input.workdir === 'string') {
    return normalizeFilePath(input.workdir);
  }
  
  // 检查环境变量中的路径
  if (input.env) {
    const envPaths = ['PWD', 'CWD', 'WORKDIR', 'PROJECT_ROOT'];
    for (const envVar of envPaths) {
      if (input.env[envVar] && typeof input.env[envVar] === 'string') {
        return normalizeFilePath(input.env[envVar]);
      }
    }
  }
  
  return null;
}

/**
 * 目录操作工具路径提取器
 * @param {Object} input - 目录工具输入
 * @returns {string|null} 目录路径
 */
export function extractFromDirectoryTool(input) {
  const path = extractFilePath(input, [
    'dir', 'directory', 'folder', 'path',
    'source', 'target', 'destination'
  ]);
  
  if (path) {
    // 确保目录路径以斜杠结尾
    const normalized = normalizeFilePath(path);
    if (!normalized.endsWith('/')) {
      return normalized + '/';
    }
    return normalized;
  }
  
  return null;
}

/**
 * URL工具路径提取器
 * @param {Object} input - URL工具输入
 * @returns {string|null} 文件路径
 */
export function extractFromUrlTool(input) {
  if (!input || typeof input !== 'object') {
    return null;
  }
  
  // 检查URL字段
  const urlFields = ['url', 'uri', 'link', 'href'];
  for (const field of urlFields) {
    const value = input[field];
    if (value && typeof value === 'string') {
      // 检查是否为file:// URL
      if (value.startsWith('file://')) {
        const filePath = value.slice(7); // 移除file://
        return normalizeFilePath(filePath);
      }
      
      // 检查是否为本地路径样式的URL
      if (value.includes('://') && !value.startsWith('http')) {
        // 可能是其他协议的URL，忽略
        continue;
      }
      
      // 检查是否看起来像文件路径
      if (value.includes('/') || value.includes('\\') || value.includes('.')) {
        // 可能是相对或绝对路径
        return normalizeFilePath(value);
      }
    }
  }
  
  return null;
}

/**
 * 多文件操作路径提取器
 * @param {Object} input - 多文件工具输入
 * @returns {Array} 文件路径数组
 */
export function extractMultipleFilePaths(input) {
  if (!input || typeof input !== 'object') {
    return [];
  }
  
  const paths = [];
  
  // 检查数组字段
  const arrayFields = ['files', 'paths', 'sources', 'targets'];
  for (const field of arrayFields) {
    const value = input[field];
    if (Array.isArray(value)) {
      for (const item of value) {
        if (typeof item === 'string' && item.trim()) {
          paths.push(normalizeFilePath(item.trim()));
        }
      }
    }
  }
  
  // 检查逗号分隔的字符串
  const stringFields = ['file_list', 'path_list', 'files'];
  for (const field of stringFields) {
    const value = input[field];
    if (typeof value === 'string' && value.trim()) {
      const items = value.split(/[,;\s]+/);
      for (const item of items) {
        if (item.trim()) {
          paths.push(normalizeFilePath(item.trim()));
        }
      }
    }
  }
  
  // 去重
  return [...new Set(paths)];
}

/**
 * 根据工具名称选择合适的提取器
 * @param {string} toolName - 工具名称
 * @returns {Function} 路径提取函数
 */
export function getExtractorForTool(toolName) {
  if (!toolName || typeof toolName !== 'string') {
    return extractFilePath;
  }
  
  const nameLower = toolName.toLowerCase();
  
  // 根据工具名称选择提取器
  if (nameLower.includes('read')) {
    return extractFromFileRead;
  }
  
  if (nameLower.includes('write')) {
    return extractFromFileWrite;
  }
  
  if (nameLower.includes('edit')) {
    return extractFromFileEdit;
  }
  
  if (nameLower.includes('exec') || nameLower.includes('cmd') || nameLower.includes('shell')) {
    return extractFromExec;
  }
  
  if (nameLower.includes('dir') || nameLower.includes('directory') || nameLower.includes('folder')) {
    return extractFromDirectoryTool;
  }
  
  if (nameLower.includes('url') || nameLower.includes('uri') || nameLower.includes('http')) {
    return extractFromUrlTool;
  }
  
  if (nameLower.includes('file') && nameLower.includes('multiple')) {
    return extractMultipleFilePaths;
  }
  
  // 默认使用通用提取器
  return extractFilePath;
}

/**
 * 创建智能路径提取器
 * @param {Object} toolInfo - 工具信息
 * @returns {Function} 智能提取函数
 */
export function createSmartExtractor(toolInfo) {
  const { name, tool } = toolInfo;
  const baseExtractor = getExtractorForTool(name);
  
  return function smartExtract(input, context) {
    try {
      // 使用基础提取器
      const baseResult = baseExtractor(input);
      
      if (baseResult) {
        return baseResult;
      }
      
      // 如果基础提取器失败，尝试其他方法
      
      // 方法1: 检查工具参数模式
      if (tool.parameters) {
        const params = tool.parameters;
        for (const paramName in params) {
          const paramSchema = params[paramName];
          if (paramSchema && typeof paramSchema === 'object') {
            // 检查参数描述是否包含文件相关关键词
            const desc = paramSchema.description || '';
            const descLower = desc.toLowerCase();
            if (descLower.includes('file') || descLower.includes('path')) {
              const value = input[paramName];
              if (value && typeof value === 'string') {
                return normalizeFilePath(value);
              }
            }
          }
        }
      }
      
      // 方法2: 检查上下文中的活动文件
      if (context && context.activeFile) {
        return normalizeFilePath(context.activeFile);
      }
      
      // 方法3: 从命令历史中推断
      if (context && context.recentCommands) {
        const recent = context.recentCommands;
        for (const cmd of recent) {
          if (cmd.tool === name && cmd.input) {
            const inferred = baseExtractor(cmd.input);
            if (inferred) {
              return inferred;
            }
          }
        }
      }
      
      return null;
    } catch (error) {
      // 提取失败，返回null但不抛出异常
      console.warn(`Path extraction failed for tool ${name}:`, error.message);
      return null;
    }
  };
}

/**
 * 验证提取的路径
 * @param {string} path - 提取的路径
 * @param {Object} options - 验证选项
 * @returns {Object} 验证结果
 */
export function validateExtractedPath(path, options = {}) {
  const defaults = {
    maxLength: 1024,
    allowAbsolute: true,
    allowRelative: true,
    allowNetworkPaths: false,
    allowedExtensions: null,
    blockedPatterns: ['..', '../', '~/..']
  };
  
  const config = { ...defaults, ...options };
  
  if (!path || typeof path !== 'string') {
    return { valid: false, reason: '路径为空或不是字符串' };
  }
  
  // 检查长度
  if (path.length > config.maxLength) {
    return { valid: false, reason: `路径过长 (${path.length} > ${config.maxLength})` };
  }
  
  // 检查路径遍历
  for (const pattern of config.blockedPatterns) {
    if (path.includes(pattern)) {
      return { valid: false, reason: `路径包含被阻止的模式: ${pattern}` };
    }
  }
  
  // 检查绝对路径
  const isAbsolute = path.startsWith('/') || /^[a-z]:[\\/]/i.test(path);
  if (isAbsolute && !config.allowAbsolute) {
    return { valid: false, reason: '不允许绝对路径' };
  }
  
  // 检查相对路径
  const isRelative = !isAbsolute && (path.startsWith('./') || path.startsWith('../'));
  if (isRelative && !config.allowRelative) {
    return { valid: false, reason: '不允许相对路径' };
  }
  
  // 检查网络路径
  const isNetwork = path.startsWith('//') || path.startsWith('\\\\');
  if (isNetwork && !config.allowNetworkPaths) {
    return { valid: false, reason: '不允许网络路径' };
  }
  
  // 检查文件扩展名
  if (config.allowedExtensions && Array.isArray(config.allowedExtensions)) {
    const ext = path.split('.').pop().toLowerCase();
    if (!config.allowedExtensions.includes(ext)) {
      return { valid: false, reason: `文件扩展名不被允许: .${ext}` };
    }
  }
  
  // 检查危险字符
  const dangerousChars = [';', '|', '&', '`', '$', '(', ')', '{', '}', '[', ']'];
  for (const char of dangerousChars) {
    if (path.includes(char)) {
      return { valid: false, reason: `路径包含危险字符: ${char}` };
    }
  }
  
  return { valid: true, normalized: normalizeFilePath(path) };
}

export default {
  extractFilePath,
  extractFromFileRead,
  extractFromFileWrite,
  extractFromFileEdit,
  extractFromExec,
  extractFromDirectoryTool,
  extractFromUrlTool,
  extractMultipleFilePaths,
  getExtractorForTool,
  createSmartExtractor,
  validateExtractedPath
};