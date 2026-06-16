#!/usr/bin/env node

/**
 * 图像分析器模块 v2.0 - 深度优化版
 * 
 * 增强功能:
 * - 亮度/对比度分析
 * - 文本密度估计（区分截图vs照片）
 * - 主色提取
 * - 内容复杂度评分
 * - 边缘直方图分析（改进类型估计）
 * - 颜色直方图分析
 * - 图像清晰度评估
 * 
 * 版本: 2.0.0
 */

const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

class ImageAnalyzer {
  constructor(options = {}) {
    this.options = {
      maxFileSizeMB: options.maxFileSizeMB || 10,
      supportedFormats: options.supportedFormats || ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'tiff'],
      enableThumbnail: options.enableThumbnail !== false,
      thumbnailSize: options.thumbnailSize || { width: 200, height: 200 },
      enableDeepAnalysis: options.enableDeepAnalysis !== false,
      sampleSize: options.sampleSize || 100, // 用于直方图分析的采样点数量
      ...options
    };
    
    console.log('图像分析器 v2.0 初始化完成');
  }
  
  /**
   * 分析图像文件（增强版）
   */
  async analyzeImage(imagePath) {
    try {
      if (!fs.existsSync(imagePath)) {
        throw new Error(`图像文件不存在: ${imagePath}`);
      }
      
      const stats = fs.statSync(imagePath);
      const fileSizeMB = stats.size / (1024 * 1024);
      if (fileSizeMB > this.options.maxFileSizeMB) {
        throw new Error(`图像文件过大: ${fileSizeMB.toFixed(2)}MB > ${this.options.maxFileSizeMB}MB`);
      }
      
      const image = sharp(imagePath);
      const metadata = await image.metadata();
      const { width, height } = metadata;
      
      // 基础分析
      const analysis = {
        file_info: {
          path: imagePath,
          name: path.basename(imagePath),
          ext: path.extname(imagePath).toLowerCase(),
          size_bytes: stats.size,
          size_mb: parseFloat(fileSizeMB.toFixed(2)),
          created: stats.birthtime,
          modified: stats.mtime
        },
        image_metadata: {
          format: metadata.format,
          width,
          height,
          channels: metadata.channels,
          depth: metadata.depth,
          density: metadata.density,
          space: metadata.space,
          has_alpha: metadata.hasAlpha,
          has_profile: metadata.hasProfile,
          orientation: metadata.orientation,
          is_animated: (metadata.pages || 1) > 1,
          pages: metadata.pages || 1,
          total_pixels: width * height
        },
        analysis: {
          aspect_ratio: this.calculateAspectRatio(width, height),
          resolution_dpi: metadata.density || 72,
          color_mode: this.determineColorMode(metadata),
          estimated_type: 'general_image', // 将在深度分析中更新
          quality_indicators: this.assessQualityIndicators(metadata)
        },
        timestamp: new Date().toISOString()
      };
      
      // 深度分析
      if (this.options.enableDeepAnalysis && width && height) {
        await this.performDeepAnalysis(image, analysis, width, height);
      }
      
      // 最终类型估计（结合文件名+深度分析）
      analysis.analysis.estimated_type = this.estimateImageType(metadata, imagePath, analysis);
      
      // 缩略图生成
      if (this.options.enableThumbnail) {
        try {
          const thumbnailBuffer = await image
            .resize(this.options.thumbnailSize.width, this.options.thumbnailSize.height, {
              fit: 'inside',
              withoutEnlargement: true
            })
            .toBuffer();
          analysis.thumbnail = {
            data_uri: `data:image/${metadata.format};base64,${thumbnailBuffer.toString('base64')}`,
            width: this.options.thumbnailSize.width,
            height: this.options.thumbnailSize.height
          };
        } catch (thumbErr) {
          console.warn('生成缩略图失败:', thumbErr.message);
        }
      }
      
      return analysis;
      
    } catch (error) {
      console.error('图像分析失败:', error.message);
      throw error;
    }
  }
  
  /**
   * 深度分析 - 像素级特征提取
   */
  async performDeepAnalysis(image, analysis, width, height) {
    const deepAnalysis = analysis.analysis;
    
    try {
      // 缩小图像用于采样分析
      const sampleWidth = Math.min(width, this.options.sampleSize);
      const sampleHeight = Math.min(height, this.options.sampleSize);
      
      const rawData = await image
        .resize(sampleWidth, sampleHeight, { fit: 'fill' })
        .raw()
        .toBuffer();
      
      const channels = analysis.image_metadata.channels || 3;
      
      // 1. 亮度分析
      deepAnalysis.brightness = this.analyzeBrightness(rawData, sampleWidth, sampleHeight, channels);
      
      // 2. 对比度分析
      deepAnalysis.contrast = this.analyzeContrast(rawData, sampleWidth, sampleHeight, channels);
      
      // 3. 文本密度估计
      deepAnalysis.text_density = this.estimateTextDensity(rawData, sampleWidth, sampleHeight, channels);
      
      // 4. 主色提取
      deepAnalysis.dominant_colors = this.extractDominantColors(rawData, sampleWidth, sampleHeight, channels);
      
      // 5. 内容复杂度
      deepAnalysis.complexity = this.calculateComplexity(rawData, sampleWidth, sampleHeight, channels);
      
      // 6. 清晰度评估
      deepAnalysis.sharpness = this.assessSharpness(rawData, sampleWidth, sampleHeight, channels);
      
      // 7. 饱和度分析
      deepAnalysis.saturation = this.analyzeSaturation(rawData, sampleWidth, sampleHeight, channels);
      
    } catch (err) {
      console.warn('深度分析部分失败:', err.message);
      deepAnalysis.deep_analysis_error = err.message;
    }
  }
  
  /**
   * 亮度分析
   */
  analyzeBrightness(data, w, h, channels) {
    let totalLuminance = 0;
    const pixelCount = w * h;
    const luminances = [];
    
    for (let i = 0; i < data.length; i += channels) {
      const r = data[i];
      const g = data[i + 1] || r;
      const b = data[i + 2] || r;
      // 感知亮度 (ITU-R BT.601)
      const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
      totalLuminance += luminance;
      luminances.push(luminance);
    }
    
    const mean = totalLuminance / pixelCount;
    
    // 计算中位数
    luminances.sort((a, b) => a - b);
    const median = luminances[Math.floor(pixelCount / 2)];
    
    // 暗像素比例 (< 50)
    const darkRatio = luminances.filter(l => l < 50).length / pixelCount;
    // 亮像素比例 (> 200)
    const brightRatio = luminances.filter(l => l > 200).length / pixelCount;
    
    let level;
    if (mean < 60) level = 'very_dark';
    else if (mean < 100) level = 'dark';
    else if (mean < 160) level = 'medium';
    else if (mean < 210) level = 'bright';
    else level = 'very_bright';
    
    return {
      mean: Math.round(mean),
      median: Math.round(median),
      level,
      dark_pixel_ratio: parseFloat(darkRatio.toFixed(3)),
      bright_pixel_ratio: parseFloat(brightRatio.toFixed(3))
    };
  }
  
  /**
   * 对比度分析
   */
  analyzeContrast(data, w, h, channels) {
    let totalLuminance = 0;
    const luminances = [];
    
    for (let i = 0; i < data.length; i += channels) {
      const r = data[i];
      const g = data[i + 1] || r;
      const b = data[i + 2] || r;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      totalLuminance += lum;
      luminances.push(lum);
    }
    
    const pixelCount = w * h;
    const mean = totalLuminance / pixelCount;
    
    // 标准差
    const variance = luminances.reduce((sum, l) => sum + Math.pow(l - mean, 2), 0) / pixelCount;
    const stdDev = Math.sqrt(variance);
    
    // 归一化对比度 (0-1)
    const normalizedContrast = Math.min(stdDev / 128, 1);
    
    let level;
    if (normalizedContrast < 0.15) level = 'low';
    else if (normalizedContrast < 0.35) level = 'medium';
    else if (normalizedContrast < 0.55) level = 'high';
    else level = 'very_high';
    
    return {
      std_dev: Math.round(stdDev),
      normalized: parseFloat(normalizedContrast.toFixed(3)),
      level
    };
  }
  
  /**
   * 文本密度估计（基于边缘检测的高频区域比例）
   */
  estimateTextDensity(data, w, h, channels) {
    const luminances = [];
    
    for (let i = 0; i < data.length; i += channels) {
      const r = data[i];
      const g = data[i + 1] || r;
      const b = data[i + 2] || r;
      luminances.push(0.299 * r + 0.587 * g + 0.114 * b);
    }
    
    // 简单的边缘检测 - 水平+垂直梯度
    let edgeCount = 0;
    const threshold = 30; // 边缘阈值
    
    for (let y = 0; y < h - 1; y++) {
      for (let x = 0; x < w - 1; x++) {
        const idx = y * w + x;
        const right = y * w + (x + 1);
        const down = (y + 1) * w + x;
        
        const hGrad = Math.abs(luminances[right] - luminances[idx]);
        const vGrad = Math.abs(luminances[down] - luminances[idx]);
        
        if (hGrad > threshold || vGrad > threshold) {
          edgeCount++;
        }
      }
    }
    
    const totalPixels = (w - 1) * (h - 1);
    const density = edgeCount / totalPixels;
    
    let level;
    if (density < 0.05) level = 'minimal';       // 照片、渐变背景
    else if (density < 0.12) level = 'low';      // 简单图形
    else if (density < 0.25) level = 'medium';   // 混合内容
    else if (density < 0.45) level = 'high';     // 文本较多
    else level = 'very_high';                     // 大量文本/代码
    
    return {
      density: parseFloat(density.toFixed(4)),
      level,
      is_likely_text: density > 0.15
    };
  }
  
  /**
   * 主色提取（简化版 - 颜色量化）
   */
  extractDominantColors(data, w, h, channels) {
    const colorBuckets = new Map();
    const step = Math.max(1, Math.floor((w * h) / 500)); // 采样
    
    for (let i = 0; i < data.length; i += channels * step) {
      if (i + 2 >= data.length) break;
      const r = data[i];
      const g = data[i + 1] || r;
      const b = data[i + 2] || r;
      
      // 量化到32级
      const qr = Math.round(r / 32) * 32;
      const qg = Math.round(g / 32) * 32;
      const qb = Math.round(b / 32) * 32;
      const key = `${qr},${qg},${qb}`;
      
      colorBuckets.set(key, (colorBuckets.get(key) || 0) + 1);
    }
    
    // 取前5个主色
    const sortedEntries = [...colorBuckets.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
    const maxCount = sortedEntries[0]?.[1] || 1;
    const sorted = sortedEntries.map(([key, count]) => {
        const [r, g, b] = key.split(',').map(Number);
        return {
          rgb: [r, g, b],
          hex: `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`,
          ratio: parseFloat((count / maxCount).toFixed(3))
        };
      });
    
    // 判断主色调
    const dominant = sorted[0]?.rgb || [0, 0, 0];
    const [dr, dg, db] = dominant;
    let hue_category = 'neutral';
    
    if (dr > dg && dr > db) hue_category = dr - Math.max(dg, db) > 40 ? 'red' : 'warm';
    else if (dg > dr && dg > db) hue_category = dg - Math.max(dr, db) > 40 ? 'green' : 'cool';
    else if (db > dr && db > dg) hue_category = db - Math.max(dr, dg) > 40 ? 'blue' : 'cool';
    
    if (Math.abs(dr - dg) < 30 && Math.abs(dg - db) < 30 && Math.abs(dr - db) < 30) {
      hue_category = dr > 200 ? 'white' : dr < 50 ? 'black' : 'gray';
    }
    
    return {
      colors: sorted,
      primary: sorted[0] || null,
      hue_category,
      color_diversity: sorted.length
    };
  }
  
  /**
   * 内容复杂度评分
   */
  calculateComplexity(data, w, h, channels) {
    const luminances = [];
    
    for (let i = 0; i < data.length; i += channels) {
      const r = data[i];
      const g = data[i + 1] || r;
      const b = data[i + 2] || r;
      luminances.push(0.299 * r + 0.587 * g + 0.114 * b);
    }
    
    // 计算局部方差（分块）
    const blockSize = 8;
    const blocksX = Math.floor(w / blockSize);
    const blocksY = Math.floor(h / blockSize);
    const blockVariances = [];
    
    for (let by = 0; by < blocksY; by++) {
      for (let bx = 0; bx < blocksX; bx++) {
        const blockLums = [];
        for (let y = by * blockSize; y < (by + 1) * blockSize && y < h; y++) {
          for (let x = bx * blockSize; x < (bx + 1) * blockSize && x < w; x++) {
            blockLums.push(luminances[y * w + x]);
          }
        }
        if (blockLums.length > 0) {
          const mean = blockLums.reduce((s, v) => s + v, 0) / blockLums.length;
          const vari = blockLums.reduce((s, v) => s + Math.pow(v - mean, 2), 0) / blockLums.length;
          blockVariances.push(vari);
        }
      }
    }
    
    if (blockVariances.length === 0) return { score: 0, level: 'unknown' };
    
    const meanVariance = blockVariances.reduce((s, v) => s + v, 0) / blockVariances.length;
    const varianceOfVariances = blockVariances.reduce((s, v) => s + Math.pow(v - meanVariance, 2), 0) / blockVariances.length;
    
    // 综合复杂度评分 (0-100)
    const complexityScore = Math.min(
      Math.round((Math.sqrt(meanVariance) * 2 + Math.sqrt(varianceOfVariances) * 1.5)),
      100
    );
    
    let level;
    if (complexityScore < 20) level = 'very_low';     // 纯色/简单渐变
    else if (complexityScore < 40) level = 'low';     // 简单图形
    else if (complexityScore < 60) level = 'medium';  // 一般照片
    else if (complexityScore < 80) level = 'high';    // 复杂场景
    else level = 'very_high';                          // 极其复杂
    
    return {
      score: complexityScore,
      level,
      block_count: blockVariances.length
    };
  }
  
  /**
   * 清晰度评估（基于拉普拉斯方差）
   */
  assessSharpness(data, w, h, channels) {
    const luminances = [];
    
    for (let i = 0; i < data.length; i += channels) {
      const r = data[i];
      const g = data[i + 1] || r;
      const b = data[i + 2] || r;
      luminances.push(0.299 * r + 0.587 * g + 0.114 * b);
    }
    
    // 拉普拉斯算子
    const laplacianValues = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        const lap = 
          -luminances[(y-1)*w + x] 
          - luminances[y*w + (x-1)] + 4 * luminances[idx]
          - luminances[y*w + (x+1)] 
          - luminances[(y+1)*w + x];
        laplacianValues.push(lap);
      }
    }
    
    if (laplacianValues.length === 0) return { variance: 0, level: 'unknown' };
    
    const mean = laplacianValues.reduce((s, v) => s + v, 0) / laplacianValues.length;
    const variance = laplacianValues.reduce((s, v) => s + Math.pow(v - mean, 2), 0) / laplacianValues.length;
    
    let level;
    if (variance < 50) level = 'blurry';
    else if (variance < 150) level = 'slightly_blurry';
    else if (variance < 500) level = 'acceptable';
    else if (variance < 1500) level = 'sharp';
    else level = 'very_sharp';
    
    return {
      variance: Math.round(variance),
      level,
      is_blurry: variance < 100
    };
  }
  
  /**
   * 饱和度分析
   */
  analyzeSaturation(data, w, h, channels) {
    if (channels < 3) return { mean: 0, level: 'grayscale' };
    
    const saturations = [];
    for (let i = 0; i < data.length; i += channels) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const sat = max === 0 ? 0 : (max - min) / max;
      saturations.push(sat);
    }
    
    const mean = saturations.reduce((s, v) => s + v, 0) / saturations.length;
    
    let level;
    if (mean < 0.05) level = 'grayscale';
    else if (mean < 0.15) level = 'low_saturation';
    else if (mean < 0.35) level = 'medium_saturation';
    else if (mean < 0.55) level = 'high_saturation';
    else level = 'vivid';
    
    return {
      mean: parseFloat(mean.toFixed(3)),
      level
    };
  }
  
  /**
   * 计算宽高比
   */
  calculateAspectRatio(width, height) {
    if (!width || !height) return 'unknown';
    
    const gcd = (a, b) => b === 0 ? a : gcd(b, a % b);
    const divisor = gcd(width, height);
    
    return `${width / divisor}:${height / divisor}`;
  }
  
  /**
   * 确定颜色模式
   */
  determineColorMode(metadata) {
    if (!metadata.channels) return 'unknown';
    
    switch (metadata.channels) {
      case 1: return 'grayscale';
      case 2: return 'grayscale+alpha';
      case 3: return 'rgb';
      case 4: return 'rgba';
      default: return `unknown (${metadata.channels} channels)`;
    }
  }
  
  /**
   * 估计图像类型（v2 - 结合文件名、元数据、深度分析）
   */
  estimateImageType(metadata, imagePath, analysis) {
    const fileName = path.basename(imagePath).toLowerCase();
    const width = metadata.width;
    const height = metadata.height;
    const aspectRatio = width / height;
    const deep = analysis?.analysis;
    
    // 文件名强匹配
    const namePatterns = [
      { pattern: /screenshot|截屏|截图|snip|screen/i, type: 'screenshot', conf: 0.9 },
      { pattern: /code|编程|源码|program/i, type: 'code', conf: 0.85 },
      { pattern: /diagram|架构|流程图|flowchart|uml/i, type: 'diagram', conf: 0.9 },
      { pattern: /chart|graph|图表|plot|数据图/i, type: 'chart', conf: 0.85 },
      { pattern: /logo|icon|图标|favicon/i, type: 'logo_icon', conf: 0.9 },
      { pattern: /photo|照片|picture|photo_/i, type: 'photograph', conf: 0.85 },
      { pattern: /banner|header|封面|hero/i, type: 'banner', conf: 0.85 },
      { pattern: /error|错误|bug|exception/i, type: 'error', conf: 0.85 },
      { pattern: /terminal|终端|console|命令行/i, type: 'terminal', conf: 0.85 },
      { pattern: /doc|文档|readme|说明|guide/i, type: 'document', conf: 0.8 },
      { pattern: /ui|界面|design|设计|mockup|wireframe|prototype/i, type: 'ui_design', conf: 0.85 },
      { pattern: /meme|表情包|搞笑|funny/i, type: 'meme', conf: 0.85 }
    ];
    
    for (const { pattern, type, conf } of namePatterns) {
      if (pattern.test(fileName)) return type;
    }
    
    // 深度分析特征匹配
    if (deep) {
      // 文本密度高 → 可能是文档/代码/终端截图
      if (deep.text_density?.is_likely_text) {
        if (deep.brightness?.bright_pixel_ratio > 0.6) return 'document';
        if (deep.brightness?.level === 'very_dark' || deep.brightness?.level === 'dark') return 'terminal';
        return 'code';
      }
      
      // 低饱和度 + 低复杂度 → 图表/示意图
      if (deep.saturation?.level === 'low_saturation' && deep.complexity?.score < 30) {
        return 'diagram';
      }
      
      // 高对比度 + 中等复杂度 → 图表
      if (deep.contrast?.level === 'high' && deep.complexity?.score < 50) {
        return 'chart';
      }
      
      // 照片特征：中等复杂度 + 自然饱和度
      if (deep.complexity?.score >= 30 && deep.complexity?.score <= 70 &&
          deep.saturation?.level === 'medium_saturation') {
        return 'photograph';
      }
      
      // 高亮度 + 低复杂度 → 简单UI
      if (deep.brightness?.bright_pixel_ratio > 0.5 && deep.complexity?.score < 40) {
        return 'ui_design';
      }
      
      // 模糊 → 可能是错误截图或低质量图
      if (deep.sharpness?.is_blurry) {
        return 'photograph';
      }
    }
    
    // 尺寸特征
    if (width < 200 && height < 200) return 'logo_icon';
    if (width < 512 && height < 512) return 'logo_icon';
    
    if (aspectRatio > 3 || aspectRatio < 0.33) return 'banner';
    
    // 常见屏幕比例
    if (Math.abs(aspectRatio - 16/9) < 0.15 || 
        Math.abs(aspectRatio - 16/10) < 0.15 ||
        Math.abs(aspectRatio - 4/3) < 0.15) {
      return 'screenshot';
    }
    
    return 'general_image';
  }
  
  /**
   * 评估质量指标
   */
  assessQualityIndicators(metadata) {
    const totalPixels = metadata.width * metadata.height;
    
    return {
      resolution_adequate: totalPixels >= 64000,
      color_depth_adequate: metadata.depth === 'uchar' && metadata.channels >= 3,
      format_supported: this.options.supportedFormats.includes(metadata.format?.toLowerCase()),
      size_reasonable: true,
      high_resolution: totalPixels >= 2073600,  // 1920x1080
      is_animated: (metadata.pages || 1) > 1
    };
  }
  
  /**
   * 批量分析图像
   */
  async analyzeImages(imagePaths) {
    const results = [];
    for (const imagePath of imagePaths) {
      try {
        const analysis = await this.analyzeImage(imagePath);
        results.push({ success: true, path: imagePath, analysis });
      } catch (error) {
        results.push({ success: false, path: imagePath, error: error.message });
      }
    }
    return results;
  }
  
  /**
   * 生成分析报告
   */
  generateReport(analyses) {
    const successful = analyses.filter(a => a.success);
    const failed = analyses.filter(a => !a.success);
    
    const report = {
      summary: {
        total: analyses.length,
        successful: successful.length,
        failed: failed.length,
        success_rate: analyses.length > 0 ? (successful.length / analyses.length * 100).toFixed(1) + '%' : '0%'
      },
      by_type: {},
      by_size: { small: 0, medium: 0, large: 0, huge: 0 },
      by_format: {},
      by_brightness: {},
      by_complexity: {},
      failed_files: failed.map(f => ({ path: f.path, error: f.error }))
    };
    
    successful.forEach(result => {
      const a = result.analysis;
      const type = a.analysis.estimated_type;
      const format = a.image_metadata.format;
      const sizeMB = a.file_info.size_mb;
      
      report.by_type[type] = (report.by_type[type] || 0) + 1;
      report.by_format[format] = (report.by_format[format] || 0) + 1;
      
      if (sizeMB < 0.1) report.by_size.small++;
      else if (sizeMB < 1) report.by_size.medium++;
      else if (sizeMB < 5) report.by_size.large++;
      else report.by_size.huge++;
      
      if (a.analysis.brightness) {
        const bl = a.analysis.brightness.level;
        report.by_brightness[bl] = (report.by_brightness[bl] || 0) + 1;
      }
      
      if (a.analysis.complexity) {
        const cl = a.analysis.complexity.level;
        report.by_complexity[cl] = (report.by_complexity[cl] || 0) + 1;
      }
    });
    
    return report;
  }
}

// 示例
async function runExample() {
  console.log('=== 图像分析器 v2.0 示例 ===\n');
  
  const analyzer = new ImageAnalyzer({
    maxFileSizeMB: 5,
    enableDeepAnalysis: true
  });
  
  const exampleImage = path.join(__dirname, 'build-your-own-x-fork', 'codecrafters-banner.png');
  
  if (!fs.existsSync(exampleImage)) {
    console.log('示例图像不存在');
    return;
  }
  
  try {
    const analysis = await analyzer.analyzeImage(exampleImage);
    console.log('类型:', analysis.analysis.estimated_type);
    console.log('亮度:', analysis.analysis.brightness?.level);
    console.log('对比度:', analysis.analysis.contrast?.level);
    console.log('文本密度:', analysis.analysis.text_density?.level);
    console.log('复杂度:', analysis.analysis.complexity?.level);
    console.log('清晰度:', analysis.analysis.sharpness?.level);
    console.log('主色:', analysis.analysis.dominant_colors?.hue_category);
    console.log('饱和度:', analysis.analysis.saturation?.level);
  } catch (error) {
    console.error('分析失败:', error.message);
  }
}

if (require.main === module) {
  runExample();
}

module.exports = ImageAnalyzer;
