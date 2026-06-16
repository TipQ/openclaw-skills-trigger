/**
 * C4: 技能管道编排引擎
 * 
 * 功能:
 * - Skill Pipeline: 技能链式编排(A→B→C)
 * - Agent Swarm: 多代理并行协作
 * - 工作流定义: JSON/YAML DSL
 * - 自动依赖解析
 * - 结果传递与合并
 */

const EventEmitter = require('events');

class SkillPipeline extends EventEmitter {
  constructor(options = {}) {
    super();
    this.pipelines = new Map();
    this.executions = new Map();
    this.maxConcurrency = options.maxConcurrency || 5;
  }
  
  /**
   * 定义管道
   * @param {object} definition - 管道定义
   */
  define(definition) {
    const { id, name, stages, onError } = definition;
    
    if (!id || !stages || !Array.isArray(stages)) {
      throw new Error('管道定义需要 id 和 stages 数组');
    }
    
    // 验证阶段
    stages.forEach((stage, i) => {
      if (!stage.skill && !stage.parallel) {
        throw new Error(`阶段 ${i} 缺少 skill 或 parallel 定义`);
      }
    });
    
    this.pipelines.set(id, {
      id,
      name: name || id,
      stages,
      onError: onError || 'stop', // stop | skip | continue
      createdAt: new Date().toISOString()
    });
    
    this.emit('pipeline:defined', { id, stages: stages.length });
    console.log(`管道已定义: ${name || id} (${stages.length} 阶段)`);
    
    return this;
  }
  
  /**
   * 执行管道
   * @param {string} pipelineId - 管道ID
   * @param {object} input - 输入数据
   * @param {object} executors - 技能执行器映射 {skillId: fn}
   */
  async execute(pipelineId, input = {}, executors = {}) {
    const pipeline = this.pipelines.get(pipelineId);
    if (!pipeline) throw new Error(`管道不存在: ${pipelineId}`);
    
    const executionId = `exec_${Date.now()}_${Math.random().toString(36).slice(2,6)}`;
    const execution = {
      id: executionId,
      pipelineId,
      status: 'running',
      startedAt: new Date().toISOString(),
      stages: [],
      results: {},
      errors: []
    };
    
    this.executions.set(executionId, execution);
    this.emit('pipeline:started', { executionId, pipelineId });
    
    let context = { ...input };
    
    for (let i = 0; i < pipeline.stages.length; i++) {
      const stage = pipeline.stages[i];
      const stageResult = {
        index: i,
        name: stage.name || `stage_${i}`,
        status: 'pending',
        startedAt: null,
        completedAt: null
      };
      
      try {
        stageResult.startedAt = new Date().toISOString();
        this.emit('stage:started', { executionId, stage: i, name: stageResult.name });
        
        let output;
        
        if (stage.parallel) {
          // 并行执行多个技能
          output = await this._executeParallel(stage, context, executors);
        } else if (stage.condition) {
          // 条件执行
          if (this._evaluateCondition(stage.condition, context)) {
            output = await this._executeStage(stage, context, executors);
          } else {
            output = { skipped: true, reason: '条件未满足' };
          }
        } else {
          // 顺序执行
          output = await this._executeStage(stage, context, executors);
        }
        
        // 合并结果到上下文
        context = this._mergeContext(context, output, stage);
        
        stageResult.status = 'completed';
        stageResult.output = output;
        
      } catch (error) {
        stageResult.status = 'failed';
        stageResult.error = error.message;
        execution.errors.push({ stage: i, error: error.message });
        
        this.emit('stage:failed', { executionId, stage: i, error: error.message });
        
        if (pipeline.onError === 'stop') {
          execution.status = 'failed';
          break;
        } else if (pipeline.onError === 'skip') {
          continue;
        }
        // 'continue' → 使用之前上下文继续
      }
      
      stageResult.completedAt = new Date().toISOString();
      execution.stages.push(stageResult);
    }
    
    if (execution.status !== 'failed') {
      execution.status = 'completed';
      execution.results = context;
    }
    
    execution.completedAt = new Date().toISOString();
    execution.duration = new Date(execution.completedAt) - new Date(execution.startedAt);
    
    this.emit('pipeline:completed', { 
      executionId, 
      status: execution.status,
      duration: execution.duration 
    });
    
    return execution;
  }
  
  /**
   * 执行单个阶段
   */
  async _executeStage(stage, context, executors) {
    const executor = executors[stage.skill];
    
    if (!executor && stage.fallback) {
      // 使用回退
      console.warn(`技能 ${stage.skill} 无执行器，使用回退`);
      return { fallback: true, skill: stage.skill };
    }
    
    if (!executor) {
      throw new Error(`技能 ${stage.skill} 没有注册执行器`);
    }
    
    const timeout = stage.timeout || 30000;
    const result = await Promise.race([
      executor(context, stage.config || {}),
      new Promise((_, reject) => 
        setTimeout(() => reject(new Error(`阶段超时: ${stage.skill}`)), timeout)
      )
    ]);
    
    return {
      skill: stage.skill,
      result,
      metadata: { duration: 0 }
    };
  }
  
  /**
   * 并行执行多个技能
   */
  async _executeParallel(stage, context, executors) {
    const tasks = stage.parallel.map(skillDef => {
      const skillId = typeof skillDef === 'string' ? skillDef : skillDef.skill;
      const skillStage = { skill: skillId, config: typeof skillDef === 'object' ? skillDef.config : {} };
      return this._executeStage(skillStage, context, executors).catch(err => ({
        skill: skillId,
        error: err.message
      }));
    });
    
    const results = await Promise.all(tasks);
    
    // 合并并行结果
    const merged = {};
    results.forEach((r, i) => {
      const key = stage.parallel[i].skill || stage.parallel[i];
      merged[key] = r;
    });
    
    return {
      parallel: true,
      results: merged,
      count: results.length,
      succeeded: results.filter(r => !r.error).length
    };
  }
  
  /**
   * 评估条件
   */
  _evaluateCondition(condition, context) {
    if (typeof condition === 'function') {
      return condition(context);
    }
    
    if (typeof condition === 'string') {
      // 简单的表达式: "context.field == value"
      const match = condition.match(/context\.(\w+)\s*(==|!=|>=|<=|>|<)\s*(.+)/);
      if (match) {
        const [, field, op, rawValue] = match;
        const value = this._parseValue(rawValue.trim());
        const ctxValue = context[field];
        
        switch (op) {
          case '==': return ctxValue == value;
          case '!=': return ctxValue != value;
          case '>=': return ctxValue >= value;
          case '<=': return ctxValue <= value;
          case '>': return ctxValue > value;
          case '<': return ctxValue < value;
        }
      }
    }
    
    return true;
  }
  
  _parseValue(raw) {
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    if (raw === 'null') return null;
    if (/^['"].*['"]$/.test(raw)) return raw.slice(1, -1);
    if (!isNaN(raw)) return Number(raw);
    return raw;
  }
  
  /**
   * 合并上下文
   */
  _mergeContext(context, output, stage) {
    if (stage.merge === 'replace') {
      return output?.result || context;
    }
    
    return {
      ...context,
      [`_stage_${stage.name || 'unnamed'}`]: output,
      ...(output?.result && typeof output.result === 'object' ? output.result : {})
    };
  }
  
  /**
   * 定义多代理协作 (Agent Swarm)
   */
  defineSwarm(definition) {
    const { id, name, agents, coordinator } = definition;
    
    // 为每个代理创建一个子管道
    const swarmPipeline = {
      id,
      name: name || id,
      type: 'swarm',
      agents,
      coordinator,
      stages: [{
        name: 'dispatch',
        parallel: agents.map(a => a.skill || a.id),
        merge: 'spread'
      }, {
        name: 'coordinate',
        skill: coordinator || 'default-coordinator',
        condition: (ctx) => true
      }]
    };
    
    this.define(swarmPipeline);
    return this;
  }
  
  /**
   * 列出所有管道
   */
  listPipelines() {
    return [...this.pipelines.entries()].map(([id, p]) => ({
      id,
      name: p.name,
      type: p.type || 'sequential',
      stages: p.stages.length,
      defined: p.createdAt
    }));
  }
  
  /**
   * 获取执行历史
   */
  getExecutionHistory(limit = 10) {
    return [...this.executions.values()]
      .sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt))
      .slice(0, limit)
      .map(e => ({
        id: e.id,
        pipelineId: e.pipelineId,
        status: e.status,
        stages: e.stages.length,
        errors: e.errors.length,
        duration: e.duration,
        startedAt: e.startedAt
      }));
  }
  
  /**
   * 获取统计信息
   */
  getStats() {
    const all = [...this.executions.values()];
    const completed = all.filter(e => e.status === 'completed');
    
    return {
      pipelines: this.pipelines.size,
      total_executions: all.length,
      success_rate: all.length > 0 
        ? (completed.length / all.length * 100).toFixed(1) + '%' 
        : 'N/A',
      avg_duration_ms: completed.length > 0
        ? Math.round(completed.reduce((s, e) => s + (e.duration || 0), 0) / completed.length)
        : 0,
      max_concurrency: this.maxConcurrency
    };
  }
}

module.exports = SkillPipeline;
