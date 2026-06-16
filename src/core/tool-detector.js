/**
 * 工具检测器
 * 检测OpenClaw会话中的文件相关工具
 */

/**
 * 检测文件相关工具
 * @param {Object} sessionTools - 会话工具对象
 * @returns {Array} 检测到的文件工具列表
 */
export function detectFileTools(sessionTools) {
  if (!sessionTools || typeof sessionTools !== 'object') {
    return [];
  }
  
  const fileTools = [];
  const toolNames = Object.keys(sessionTools);
  
  // 文件工具的特征关键词
  const fileToolKeywords = [
    'file', 'read', 'write', 'edit',
    'File', 'Read', 'Write', 'Edit'
  ];
  
  // 路径相关工具关键词
  const pathToolKeywords = [
    'path', 'Path', 'directory', 'Directory',
    'folder', 'Folder', 'dir', 'Dir'
  ];
  
  for (const toolName of toolNames) {
    const tool = sessionTools[toolName];
    
    // 检查是否为有效的工具对象
    if (!tool || typeof tool !== 'object') {
      continue;
    }
    
    // 检查工具是否有call方法
    if (typeof tool.call !== 'function') {
      continue;
    }
    
    // 检查工具名称是否包含文件相关关键词
    const isFileTool = fileToolKeywords.some(keyword => 
      toolName.includes(keyword)
    );
    
    const isPathTool = pathToolKeywords.some(keyword =>
      toolName.includes(keyword)
    );
    
    // 检查工具描述是否包含文件相关关键词
    let hasFileDescription = false;
    if (tool.description && typeof tool.description === 'string') {
      const descLower = tool.description.toLowerCase();
      hasFileDescription = descLower.includes('file') || 
                          descLower.includes('read') ||
                          descLower.includes('write') ||
                          descLower.includes('edit');
    }
    
    if (isFileTool || isPathTool || hasFileDescription) {
      fileTools.push({
        name: toolName,
        tool: tool,
        type: classifyToolType(toolName, tool),
        confidence: calculateConfidence(toolName, tool, isFileTool, isPathTool, hasFileDescription)
      });
    }
  }
  
  // 按置信度排序
  fileTools.sort((a, b) => b.confidence - a.confidence);
  
  return fileTools;
}

/**
 * 分类工具类型
 * @param {string} toolName - 工具名称
 * @param {Object} tool - 工具对象
 * @returns {string} 工具类型
 */
function classifyToolType(toolName, tool) {
  const nameLower = toolName.toLowerCase();
  
  if (nameLower.includes('read')) {
    return 'read';
  }
  
  if (nameLower.includes('write')) {
    return 'write';
  }
  
  if (nameLower.includes('edit')) {
    return 'edit';
  }
  
  if (nameLower.includes('exec') || nameLower.includes('cmd')) {
    return 'exec';
  }
  
  // 根据参数推断
  if (tool.parameters) {
    const params = tool.parameters;
    if (params.file_path || params.filePath || params.path) {
      return 'file-operation';
    }
  }
  
  return 'unknown';
}

/**
 * 计算工具置信度
 * @param {string} toolName - 工具名称
 * @param {Object} tool - 工具对象
 * @param {boolean} isFileTool - 是否是文件工具
 * @param {boolean} isPathTool - 是否是路径工具
 * @param {boolean} hasFileDescription - 是否有文件描述
 * @returns {number} 置信度分数 (0-100)
 */
function calculateConfidence(toolName, tool, isFileTool, isPathTool, hasFileDescription) {
  let score = 0;
  
  // 名称匹配分数
  if (isFileTool) score += 40;
  if (isPathTool) score += 20;
  
  // 描述匹配分数
  if (hasFileDescription) score += 30;
  
  // 参数检查分数
  if (tool.parameters) {
    const params = tool.parameters;
    const hasFilePath = params.file_path || params.filePath || params.path;
    if (hasFilePath) score += 50;
  }
  
  // 特定工具名称加分
  const highConfidenceNames = [
    'FileReadTool', 'FileWriteTool', 'FileEditTool',
    'read', 'write', 'edit'
  ];
  
  if (highConfidenceNames.includes(toolName)) {
    score += 60;
  }
  
  // 上限100
  return Math.min(100, score);
}

/**
 * 获取工具的参数信息
 * @param {Object} tool - 工具对象
 * @returns {Object} 参数信息
 */
export function analyzeToolParameters(tool) {
  if (!tool || !tool.parameters) {
    return {
      hasFilePath: false,
      pathFields: [],
      schema: null
    };
  }
  
  const params = tool.parameters;
  const pathFields = [];
  
  // 常见的路径字段名称
  const possiblePathFields = [
    'file_path', 'filePath', 'path', 'file',
    'target', 'source', 'destination', 'dir',
    'directory', 'folder', 'location'
  ];
  
  for (const field of possiblePathFields) {
    if (params[field] !== undefined) {
      pathFields.push(field);
    }
  }
  
  return {
    hasFilePath: pathFields.length > 0,
    pathFields,
    schema: params
  };
}

/**
 * 生成工具拦截报告
 * @param {Array} fileTools - 文件工具列表
 * @returns {Object} 报告对象
 */
export function generateInterceptionReport(fileTools) {
  const report = {
    totalTools: fileTools.length,
    tools: [],
    summary: {
      readTools: 0,
      writeTools: 0,
      editTools: 0,
      execTools: 0,
      otherTools: 0
    },
    recommendations: []
  };
  
  for (const toolInfo of fileTools) {
    const paramAnalysis = analyzeToolParameters(toolInfo.tool);
    
    const toolReport = {
      name: toolInfo.name,
      type: toolInfo.type,
      confidence: toolInfo.confidence,
      hasFilePath: paramAnalysis.hasFilePath,
      pathFields: paramAnalysis.pathFields,
      description: toolInfo.tool.description || 'No description'
    };
    
    report.tools.push(toolReport);
    
    // 更新统计
    switch (toolInfo.type) {
      case 'read':
        report.summary.readTools++;
        break;
      case 'write':
        report.summary.writeTools++;
        break;
      case 'edit':
        report.summary.editTools++;
        break;
      case 'exec':
        report.summary.execTools++;
        break;
      default:
        report.summary.otherTools++;
    }
    
    // 生成建议
    if (toolInfo.confidence >= 70) {
      report.recommendations.push({
        tool: toolInfo.name,
        action: 'high-confidence',
        reason: '高置信度文件工具，建议拦截'
      });
    } else if (toolInfo.confidence >= 40) {
      report.recommendations.push({
        tool: toolInfo.name,
        action: 'medium-confidence',
        reason: '中等置信度，可考虑拦截'
      });
    }
  }
  
  // 总体建议
  if (report.summary.readTools > 0) {
    report.recommendations.push({
      tool: 'all',
      action: 'priority',
      reason: `检测到 ${report.summary.readTools} 个读取工具，应优先拦截`
    });
  }
  
  return report;
}

/**
 * 创建路径提取器映射
 * @param {Array} fileTools - 文件工具列表
 * @returns {Object} 路径提取器映射
 */
export function createPathExtractorMap(fileTools) {
  const extractorMap = {};
  
  for (const toolInfo of fileTools) {
    const paramAnalysis = analyzeToolParameters(toolInfo.tool);
    
    if (paramAnalysis.hasFilePath) {
      // 使用检测到的第一个路径字段
      const primaryField = paramAnalysis.pathFields[0];
      
      extractorMap[toolInfo.name] = (input) => {
        if (!input || typeof input !== 'object') {
          return null;
        }
        
        // 检查所有可能的路径字段
        for (const field of paramAnalysis.pathFields) {
          if (input[field] && typeof input[field] === 'string') {
            return input[field];
          }
        }
        
        return null;
      };
    } else if (toolInfo.type === 'exec') {
      // exec工具的特殊处理
      extractorMap[toolInfo.name] = (input) => {
        if (!input || !input.command || typeof input.command !== 'string') {
          return null;
        }
        
        const command = input.command;
        
        // 尝试从命令中提取文件路径
        // 匹配常见的文件扩展名
        const filePatterns = [
          /["']?([^"'\s]+\.(?:js|ts|py|java|cpp|h|html|css|md|txt|json|yml|yaml|xml))["']?/i,
          /(?:file|open|edit|read|write)\s+["']?([^"'\s]+\.[a-z0-9]+)["']?/i,
          /cd\s+["']?([^"'\s]+)["']?/i
        ];
        
        for (const pattern of filePatterns) {
          const match = command.match(pattern);
          if (match && match[1]) {
            return match[1];
          }
        }
        
        return null;
      };
    } else {
      // 未知工具类型，使用通用提取器
      extractorMap[toolInfo.name] = (input) => {
        if (!input || typeof input !== 'object') {
          return null;
        }
        
        // 尝试常见字段
        const commonFields = ['file_path', 'filePath', 'path', 'file', 'target', 'source'];
        for (const field of commonFields) {
          if (input[field] && typeof input[field] === 'string') {
            return input[field];
          }
        }
        
        return null;
      };
    }
  }
  
  return extractorMap;
}

/**
 * 验证工具拦截的可行性
 * @param {Object} tool - 工具对象
 * @returns {Object} 验证结果
 */
export function validateToolForInterception(tool) {
  const issues = [];
  const warnings = [];
  const canIntercept = true;
  
  // 检查call方法是否可包装
  if (typeof tool.call !== 'function') {
    issues.push('工具没有call方法，无法拦截');
    return {
      canIntercept: false,
      issues,
      warnings
    };
  }
  
  // 检查是否为只读属性（在严格模式下可能无法修改）
  try {
    const descriptor = Object.getOwnPropertyDescriptor(tool, 'call');
    if (descriptor && !descriptor.writable) {
      warnings.push('工具的call属性可能是只读的，拦截可能失败');
    }
  } catch (error) {
    // 忽略属性描述符获取错误
  }
  
  // 检查工具是否已经被包装
  if (tool.call.name === 'wrappedCall' || tool.call.toString().includes('[native code]')) {
    warnings.push('工具可能已经被包装或是原生代码');
  }
  
  return {
    canIntercept,
    issues,
    warnings
  };
}

export default {
  detectFileTools,
  analyzeToolParameters,
  generateInterceptionReport,
  createPathExtractorMap,
  validateToolForInterception
};