import { GM_info } from '$'
import { appLogger } from './logger'

/**
 * 调试信息
 */
class DebugInfo {
  logger = appLogger.sub('DebugInfo')

  constructor() {
  }

  bootstrapInfo() {
    const script = GM_info?.script
    if (!script)
      return

    this.logger.info(
      `
${script.name} 启动成功
版本: ${script.version}
开始执行脚本时间：${performance.now()} ms`,
    )
  }
}

export const debugInfo = new DebugInfo()
