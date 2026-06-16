/**
 * 路径标准化工具
 * 处理Windows/Unix路径差异，确保一致的匹配
 */

import { sep, posix } from 'path';

/**
 * 标准化文件路径为Unix风格
 * @param {string} filePath - 输入的文件路径
 * @returns {string} 标准化后的路径
 */
export function normalizeFilePath(filePath) {
  if (!filePath || typeof filePath !== 'string') {
    return '';
  }
  
  // 转换为Unix风格路径分隔符
  let normalized = filePath.replace(/\\/g, '/');
  
  // 移除冗余的路径分隔符
  normalized = normalized.replace(/\/+/g, '/');
  
  // 如果路径是绝对路径，确保以/开头
  if (normalized.startsWith('//')) {
    // Windows网络路径，保留双斜杠
    normalized = '//' + normalized.slice(2).replace(/\/+/g, '/');
  } else if (/^[A-Za-z]:\//.test(normalized)) {
    // Windows驱动器路径，转换为小写
    normalized = normalized.toLowerCase();
  }
  
  return normalized;
}

/**
 * 标准化glob pattern
 * @param {string} pattern - 输入的glob pattern
 * @returns {string} 标准化后的pattern
 */
export function normalizePattern(pattern) {
  if (!pattern || typeof pattern !== 'string') {
    return '';
  }
  
  // 处理排除模式
  const isExclude = pattern.startsWith('!');
  const basePattern = isExclude ? pattern.slice(1) : pattern;
  
  // 转换为Unix风格路径分隔符
  let normalized = basePattern.replace(/\\/g, '/');
  
  // 标准化通配符
  normalized = normalized
    .replace(/\*\*/g, '{double-star}') // 临时替换**
    .replace(/\*/g, '{star}')          // 临时替换*
    .replace(/\/+/g, '/')              // 标准化分隔符
    .replace(/\{double-star\}/g, '**') // 恢复**
    .replace(/\{star\}/g, '*');        // 恢复*
  
  // 处理特殊pattern
  if (normalized === '.') {
    normalized = '**';
  } else if (normalized === './') {
    normalized = '**/';
  }
  
  // 恢复排除标记
  if (isExclude) {
    normalized = '!' + normalized;
  }
  
  return normalized;
}

/**
 * 将相对路径转换为相对于基目录的路径
 * @param {string} filePath - 文件路径
 * @param {string} baseDir - 基目录
 * @returns {string} 相对路径
 */
export function makeRelative(filePath, baseDir) {
  const normalizedFilePath = normalizeFilePath(filePath);
  const normalizedBaseDir = normalizeFilePath(baseDir);
  
  if (!normalizedFilePath.startsWith(normalizedBaseDir)) {
    return normalizedFilePath;
  }
  
  // 移除基目录前缀
  let relative = normalizedFilePath.slice(normalizedBaseDir.length);
  
  // 移除开头的斜杠
  if (relative.startsWith('/')) {
    relative = relative.slice(1);
  }
  
  return relative || '.';
}

/**
 * 检查路径是否为绝对路径
 * @param {string} path - 路径
 * @returns {boolean} 是否为绝对路径
 */
export function isAbsolutePath(path) {
  if (!path) return false;
  
  const normalized = normalizeFilePath(path);
  return (
    normalized.startsWith('/') ||
    normalized.startsWith('//') ||
    /^[a-z]:\//.test(normalized)
  );
}

/**
 * 确保路径以斜杠结尾
 * @param {string} path - 路径
 * @returns {string} 以斜杠结尾的路径
 */
export function ensureTrailingSlash(path) {
  const normalized = normalizeFilePath(path);
  if (normalized.endsWith('/')) {
    return normalized;
  }
  return normalized + '/';
}

/**
 * 从文件路径中提取目录部分
 * @param {string} filePath - 文件路径
 * @returns {string} 目录路径
 */
export function getDirectory(filePath) {
  const normalized = normalizeFilePath(filePath);
  const lastSlash = normalized.lastIndexOf('/');
  
  if (lastSlash === -1) {
    return '';
  }
  
  return normalized.slice(0, lastSlash + 1);
}

/**
 * 获取文件名（不含目录）
 * @param {string} filePath - 文件路径
 * @returns {string} 文件名
 */
export function getFilename(filePath) {
  const normalized = normalizeFilePath(filePath);
  const lastSlash = normalized.lastIndexOf('/');
  
  if (lastSlash === -1) {
    return normalized;
  }
  
  return normalized.slice(lastSlash + 1);
}

// 所有函数都已通过命名导出，无需默认导出