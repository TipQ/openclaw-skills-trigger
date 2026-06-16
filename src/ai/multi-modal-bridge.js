#!/usr/bin/env node

/**
 * B2: 多模态交互增强 - 统一桥接器 v2.0
 * 
 * 增强:
 * - 图像+语音融合推荐（多模态联合）
 * - 语音语义增强（NLP关键词扩展+中文分词感知）
 * - 流式推荐管道
 * - 批量处理优化
 * - 插件架构（可扩展模态源）
 * - 置信度融合算法
 * 
 * 版本: 2.0.0
 */

const { RecommendationService } = require('./recommendation-service.js');

// 图像类型→项目上下文映射（v2扩展）
const IMAGE_CONTEXT_MAP = {
  'screenshot': { projectType: 'web-frontend', fileExt: '.html', description: '屏幕截图/UI设计' },
  'code': { projectType: 'development', fileExt: '.py', description: '代码截图' },
  'document': { projectType: 'docs', fileExt: '.md', description: '文档截图' },
  'diagram': { projectType: 'development', fileExt: '.py', description: '架构图/流程图' },
  'terminal': { projectType: 'scripts', fileExt: '.ps1', description: '终端/命令行截图' },
  'error': { projectType: 'development', fileExt: '.py', description: '错误信息截图' },
  'chart': { projectType: 'data', fileExt: '.csv', description: '数据图表' },
  'ui_design': { projectType: 'web-frontend', fileExt: '.html', description: 'UI设计稿' },
  'logo_icon': { projectType: 'web-frontend', fileExt: '.svg', description: 'Logo/图标' },
  'photograph': { projectType: 'general', fileExt: null, description: '照片' },
  'banner': { projectType: 'web-frontend', fileExt: '.html', description: '横幅/封面' },
  'meme': { projectType: 'general', fileExt: null, description: '表情包' },
  'general': { projectType: 'general', fileExt: null, description: '通用图像' },
  'general_image': { projectType: 'general', fileExt: null, description: '通用图像' }
};

// 语音关键词字典（扩展版 - NLP增强）
const VOICE_KEYWORD_DICT = {
  automation: {
    keywords: ['自动化', '自动', '工作流', '流程', '批处理', '定时', '任务', '调度'],
    skills: ['automation-workflows', 'desktop-control', 'agent-browser-clawdbot']
  },
  python: {
    keywords: ['python', '脚本', '写代码', '编程', 'py', '数据处理', '爬虫', '后端'],
    skills: ['python-helper', 'cli-anything', 'config-helper']
  },
  frontend: {
    keywords: ['html', '网页', '前端', 'css', '样式', '界面', 'ui', '页面', 'react', 'vue', '组件'],
    skills: ['web-helper', 'frontend-design-pro', 'agent-browser-clawdbot']
  },
  config: {
    keywords: ['json', '配置', '设置', '环境', 'env', 'yaml', '参数', '选项'],
    skills: ['config-helper', 'cli-anything', 'python-helper']
  },
  docs: {
    keywords: ['文档', 'markdown', '笔记', '记录', '说明', 'readme', '报告', '周报', '总结'],
    skills: ['personal-assistant', 'humanizer-zh', 'self-improving-agent', 'ship-learn-next']
  },
  shell: {
    keywords: ['shell', '命令', '终端', '命令行', 'cmd', 'powershell', 'bash', '执行'],
    skills: ['cli-anything', 'config-helper', 'python-helper']
  },
  excel: {
    keywords: ['excel', '表格', '数据', 'csv', 'xlsx', '统计', '计算', '公式', '分析'],
    skills: ['excel-xlsx', 'stocks-query-base-skill', 'humanizer']
  },
  ppt: {
    keywords: ['ppt', '演示', '幻灯片', 'presentation', '展示', '汇报', '讲稿'],
    skills: ['ppt-generator', 'pptx', 'diagram-maker']
  },
  design: {
    keywords: ['设计', 'design', '图', '绘图', '架构', '流程图', '图表', 'draw'],
    skills: ['diagram-maker', 'frontend-design-pro', 'web-helper']
  },
  memory: {
    keywords: ['记忆', '记住', '备忘', '提醒', '回顾', '搜索记忆', '之前', '历史'],
    skills: ['memory-manager', 'personal-assistant', 'self-improving-agent']
  },
  learning: {
    keywords: ['学习', 'learn', '教程', '指导', '怎么', '如何', 'build'],
    skills: ['build-your-own-x', 'ship-learn-next', 'self-improving-agent']
  },
  stock: {
    keywords: ['股票', 'A股', '港股', '行情', 'K线', '涨跌', '投资', '财报'],
    skills: ['stocks-query-base-skill', 'excel-xlsx', 'humanizer']
  },
  pdf: {
    keywords: ['pdf', '文档转换', '导出', '生成pdf', '报告pdf'],
    skills: ['pdf-generator', 'word-docx', 'pptx']
  },
  github: {
    keywords: ['github', 'git', '仓库', 'pr', 'issue', 'pull', 'push', 'commit', '分支'],
    skills: ['github', 'gh-issues', 'build-your-own-x']
  },
  sports: {
    keywords: ['体育', '足球', '篮球', '比赛', '赔率', 'odds', 'sport', '赛事', '联赛'],
    skills: ['sports-odds', 'stocks-query-base-skill', 'excel-xlsx']
  }
};

class MultiModalBridge {
  constructor(options = {}) {
    this.options = {
      enableFusion: options.enableFusion !== false,
      minConfidence: options.minConfidence || 0.2,
      maxRecommendations: options.maxRecommendations || 5,
      ...options
    };
    this.srv = new RecommendationService();
    this._plugins = [];
  }
  
  /**
   * 注册模态插件
   */
  registerPlugin(plugin) {
    if (typeof plugin.process === 'function' && plugin.name) {
      this._plugins.push(plugin);
      console.log(`多模态插件已注册: ${plugin.name}`);
    }
  }

  /**
   * 图像→技能推荐 (v2)
   */
  recommendFromImage(imageType, detail = '', context = {}) {
    const ctx = IMAGE_CONTEXT_MAP[imageType] || IMAGE_CONTEXT_MAP.general;
    
    const result = this.srv.recommend({
      filePath: ctx.fileExt ? `/image/analysis${ctx.fileExt}` : undefined,
      workingDir: `/project/${ctx.projectType}`,
      recentSkills: context.recentSkills || [],
      skillUsageCount: context.skillUsageCount || {}
    });

    return {
      modality: 'image',
      imageType,
      description: ctx.description,
      detail,
      context: result.context_summary,
      recommendations: result.recommended_skills.map(s => ({
        name: s.display_name,
        score: Math.round(s.score * 100),
        reason: s.reason,
        skill_id: s.skill_id
      })),
      raw: result
    };
  }

  /**
   * 语音→技能推荐 (v2 - NLP增强)
   */
  recommendFromVoice(command, context = {}) {
    if (!command || typeof command !== 'string') {
      command = '';
    }
    const keywords = command.toLowerCase();
    
    // 多类别匹配
    const categoryMatches = [];
    
    for (const [category, entry] of Object.entries(VOICE_KEYWORD_DICT)) {
      const matchedKeywords = entry.keywords.filter(kw => keywords.includes(kw));
      if (matchedKeywords.length > 0) {
        categoryMatches.push({
          category,
          matchedKeywords,
          matchCount: matchedKeywords.length,
          skills: entry.skills
        });
      }
    }
    
    // 有明确匹配 → 直接返回
    if (categoryMatches.length > 0) {
      // 按匹配数排序
      categoryMatches.sort((a, b) => b.matchCount - a.matchCount);
      
      const allSkills = [];
      const seen = new Set();
      
      for (const match of categoryMatches) {
        for (const skillId of match.skills) {
          if (!seen.has(skillId)) {
            seen.add(skillId);
            allSkills.push({
              name: this._getSkillDisplayName(skillId),
              score: Math.round(85 - allSkills.length * 7), // 递减分数
              reason: `语音命令匹配"${match.matchedKeywords.join(', ')}"关键词`,
              skill_id: skillId,
              match_category: match.category
            });
          }
        }
      }
      
      return {
        modality: 'voice',
        command,
        matched_categories: categoryMatches.map(m => m.category),
        matched_keywords: categoryMatches.flatMap(m => m.matchedKeywords),
        recommendations: allSkills.slice(0, this.options.maxRecommendations)
      };
    }
    
    // 无明确匹配 → 通过推荐服务推断
    let fileExt = null;
    let projectType = 'general';
    
    if (keywords.includes('python') || keywords.includes('脚本') || keywords.includes('写代码')) {
      fileExt = '.py'; projectType = 'python';
    } else if (keywords.includes('html') || keywords.includes('网页') || keywords.includes('前端')) {
      fileExt = '.html'; projectType = 'web-frontend';
    } else if (keywords.includes('json') || keywords.includes('配置') || keywords.includes('设置')) {
      fileExt = '.json'; projectType = 'config';
    } else if (keywords.includes('文档') || keywords.includes('markdown') || keywords.includes('笔记')) {
      fileExt = '.md'; projectType = 'docs';
    } else if (keywords.includes('shell') || keywords.includes('命令') || keywords.includes('终端')) {
      fileExt = '.sh'; projectType = 'scripts';
    }

    const result = this.srv.recommend({
      filePath: fileExt ? `/voice/cmd${fileExt}` : undefined,
      workingDir: `/project/${projectType}`,
      recentSkills: context.recentSkills || [],
      skillUsageCount: context.skillUsageCount || {}
    });

    return {
      modality: 'voice',
      command,
      matched_categories: [],
      matched_keywords: [],
      context: result.context_summary,
      recommendations: result.recommended_skills.map(s => ({
        name: s.display_name,
        score: Math.round(s.score * 100),
        reason: s.reason,
        skill_id: s.skill_id
      }))
    };
  }
  
  /**
   * 多模态融合推荐 (图像+语音)
   * 结合两种模态的信号加权融合
   */
  fuseRecommendations(imageResult, voiceResult) {
    if (!this.options.enableFusion) {
      return imageResult || voiceResult;
    }
    
    const allRecs = new Map();
    
    // 图像推荐 (权重 0.55)
    if (imageResult?.recommendations) {
      for (const rec of imageResult.recommendations) {
        allRecs.set(rec.skill_id, {
          ...rec,
          score: (rec.score || 0) * 0.55,
          sources: ['image'],
          image_score: rec.score
        });
      }
    }
    
    // 语音推荐 (权重 0.45)
    if (voiceResult?.recommendations) {
      for (const rec of voiceResult.recommendations) {
        if (allRecs.has(rec.skill_id)) {
          const existing = allRecs.get(rec.skill_id);
          existing.score += (rec.score || 0) * 0.45;
          existing.sources.push('voice');
          existing.voice_score = rec.score;
          existing.reason = `${existing.reason} | 语音: ${rec.reason}`;
        } else {
          allRecs.set(rec.skill_id, {
            ...rec,
            score: (rec.score || 0) * 0.45,
            sources: ['voice'],
            voice_score: rec.score
          });
        }
      }
    }
    
    // 两模态都匹配的加成 (+10%)
    for (const [id, rec] of allRecs) {
      if (rec.sources.includes('image') && rec.sources.includes('voice')) {
        rec.score = Math.min(100, rec.score * 1.1);
        rec.reason = `🎯 多模态融合 | ${rec.reason}`;
      }
    }
    
    // 排序
    const fused = [...allRecs.values()]
      .sort((a, b) => b.score - a.score)
      .slice(0, this.options.maxRecommendations);
    
    return {
      modality: 'fusion',
      image_type: imageResult?.imageType,
      voice_command: voiceResult?.command,
      matched_categories: voiceResult?.matched_categories || [],
      matched_keywords: voiceResult?.matched_keywords || [],
      recommendations: fused.map(r => ({
        name: r.name,
        score: Math.round(r.score),
        reason: r.reason,
        skill_id: r.skill_id,
        sources: r.sources
      }))
    };
  }
  
  /**
   * 流式推荐管道
   * 逐个产出推荐，用于实时UI更新
   */
  async *streamRecommendations(modality, input, context = {}) {
    let result;
    
    if (modality === 'image') {
      result = this.recommendFromImage(input, '', context);
    } else if (modality === 'voice') {
      result = this.recommendFromVoice(input, context);
    } else {
      yield { error: `未知模态: ${modality}` };
      return;
    }
    
    if (result?.recommendations) {
      for (const rec of result.recommendations) {
        yield rec;
        // 模拟流式延迟
        await new Promise(r => setTimeout(r, 50));
      }
      
      // 最终汇总
      yield { __done: true, summary: result };
    }
  }
  
  /**
   * 批量多模态处理
   */
  async batchProcess(items, context = {}) {
    const results = [];
    
    for (const item of items) {
      if (item.type === 'image') {
        results.push(this.recommendFromImage(item.data, item.detail || '', context));
      } else if (item.type === 'voice') {
        results.push(this.recommendFromVoice(item.data, context));
      } else if (item.type === 'fusion' && this.options.enableFusion) {
        const imgResult = this.recommendFromImage(item.imageType, '', context);
        const voiceResult = this.recommendFromVoice(item.voiceCommand, context);
        results.push(this.fuseRecommendations(imgResult, voiceResult));
      } else if (item.type === 'plugin' && item.pluginName) {
        const plugin = this._plugins.find(p => p.name === item.pluginName);
        if (plugin) {
          try {
            results.push(await plugin.process(item.data, context));
          } catch (err) {
            results.push({ error: `插件错误: ${err.message}`, plugin: item.pluginName });
          }
        }
      }
      
      // 运行插件管道
      for (const plugin of this._plugins) {
        if (typeof plugin.onEachResult === 'function') {
          try {
            await plugin.onEachResult(results[results.length - 1], context);
          } catch (err) {
            // 插件错误不应中断主流程
          }
        }
      }
    }
    
    return results;
  }

  /**
   * 列出所有支持的图像类型
   */
  getSupportedImageTypes() {
    return Object.entries(IMAGE_CONTEXT_MAP)
      .filter(([key]) => key !== 'general_image') // 去重
      .map(([key, val]) => ({
        type: key,
        description: val.description,
        mapsTo: `${val.fileExt || '通用'} / ${val.projectType}`
      }));
  }
  
  /**
   * 列出支持的语音类别
   */
  getSupportedVoiceCategories() {
    return Object.entries(VOICE_KEYWORD_DICT).map(([cat, entry]) => ({
      category: cat,
      keywords: entry.keywords.join(', '),
      skill_count: entry.skills.length
    }));
  }
  
  /**
   * 获取插件列表
   */
  getPlugins() {
    return this._plugins.map(p => ({ name: p.name, description: p.description || '' }));
  }
  
  /**
   * 获取技能显示名称
   */
  _getSkillDisplayName(skillId) {
    const displayNames = {
      'automation-workflows': '自动化工作流',
      'desktop-control': '桌面控制',
      'agent-browser-clawdbot': '浏览器自动化',
      'python-helper': 'Python助手',
      'web-helper': 'Web开发助手',
      'config-helper': '配置助手',
      'cli-anything': '命令行工具',
      'frontend-design-pro': '前端设计专家',
      'personal-assistant': '个人助理',
      'humanizer-zh': '中文人性化',
      'self-improving-agent': '自我改进代理',
      'ship-learn-next': 'Ship-Learn-Next',
      'excel-xlsx': 'Excel处理',
      'stocks-query-base-skill': 'A股分析',
      'humanizer': '人性化工具',
      'ppt-generator': 'PPT生成器',
      'pptx': 'PPTX处理',
      'diagram-maker': '图表制作',
      'memory-manager': '记忆管理',
      'build-your-own-x': 'Build Your Own X',
      'pdf-generator': 'PDF生成器',
      'word-docx': 'Word文档',
      'github': 'GitHub',
      'gh-issues': 'GitHub Issues',
      'sports-odds': '体育赔率',
      'meme-maker': '表情包制作',
      'image_generate': '图像生成'
    };
    return displayNames[skillId] || skillId;
  }
}

// ─── CLI ───────────────────────────────────────────────
function main() {
  const bridge = new MultiModalBridge();
  const args = process.argv.slice(2);

  if (args.length === 0 || args[0] === '--help') {
    console.log('B2 v2.0: 多模态交互桥接');
    console.log('用法:');
    console.log('  node multi-modal-bridge.js image <type>     图像推荐');
    console.log('  node multi-modal-bridge.js voice <text>     语音推荐');
    console.log('  node multi-modal-bridge.js fusion <img_type> <voice_text>  融合推荐');
    console.log('  node multi-modal-bridge.js list             图像类型');
    console.log('  node multi-modal-bridge.js voice-cats       语音类别');
    console.log('  node multi-modal-bridge.js plugins          插件列表');
    return;
  }

  if (args[0] === 'list') {
    console.log('支持的图像类型:');
    bridge.getSupportedImageTypes().forEach(t => {
      console.log(`  ${t.type.padEnd(18)} ${t.description.padEnd(22)} → ${t.mapsTo}`);
    });
    return;
  }
  
  if (args[0] === 'voice-cats') {
    console.log('语音类别:');
    bridge.getSupportedVoiceCategories().forEach(c => {
      console.log(`  ${c.category.padEnd(15)} [${c.keywords}] → ${c.skill_count} 技能`);
    });
    return;
  }
  
  if (args[0] === 'plugins') {
    const plugins = bridge.getPlugins();
    if (plugins.length === 0) {
      console.log('无已注册插件');
    } else {
      plugins.forEach(p => console.log(`  ${p.name}: ${p.description}`));
    }
    return;
  }

  if (args[0] === 'image' && args[1]) {
    const result = bridge.recommendFromImage(args[1], args.slice(2).join(' '));
    printResult('图像', result);
    return;
  }

  if (args[0] === 'voice' && args[1]) {
    const result = bridge.recommendFromVoice(args.slice(1).join(' '));
    printResult('语音', result);
    return;
  }
  
  if (args[0] === 'fusion' && args[1] && args[2]) {
    const imgResult = bridge.recommendFromImage(args[1]);
    const voiceResult = bridge.recommendFromVoice(args.slice(2).join(' '));
    const fused = bridge.fuseRecommendations(imgResult, voiceResult);
    console.log(`🔮 多模态融合 (图像:${args[1]} + 语音:"${args.slice(2).join(' ')}"):`);
    fused.recommendations.forEach(s => {
      console.log(`  ${s.name.padEnd(20)} ${s.score}% [${(s.sources||[]).join('+')}] — ${s.reason}`);
    });
    return;
  }

  console.log('未知命令。使用 --help 查看帮助');
}

function printResult(label, result) {
  console.log(`${label === '图像' ? '🎯' : '🎤'} ${label}分析:`);
  result.recommendations.forEach(s => {
    console.log(`  ${s.name.padEnd(20)} ${s.score}% — ${s.reason}`);
  });
}

if (require.main === module) main();

module.exports = { MultiModalBridge, IMAGE_CONTEXT_MAP, VOICE_KEYWORD_DICT };
