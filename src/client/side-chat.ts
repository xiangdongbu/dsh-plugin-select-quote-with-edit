import type { BetterSidebarLike } from './file-links.ts'

/**
 * 「在侧边对话中提问」：把选中的文本带进右侧栏的侧边对话。
 *
 * 侧边对话是 dsh-better-sidebar 提供的一个 tab 类型（`type: "sidechat"`），
 * 它把 `openTab` 暴露在 `betterSidebar` 服务上，所以我们不需要碰它的 DOM 结构，
 * 只要两件事：
 *
 * 1. `openTab({ type: 'sidechat' }, scope)` 把侧边对话切到前台；
 * 2. 等它的输入框挂载后，把选中的文本写进去（不自动发送 —— 问题该由用户补）。
 *
 * 输入框的类名带 CSS Modules 哈希（`_4BEzFa_sidechatComposerInput`），用
 * `[class*=…]` 匹配，换版本也不会断。
 */
export interface SideChatDeps {
  /** `betterSidebar` 服务；插件没装/还没就绪时为 null。 */
  service(): BetterSidebarLike | null
  /** 当前会话 id（点击那一刻读）。 */
  sessionId(): string | null
  /** 当前会话工作目录（可选，透传给 openTab 的 scope）。 */
  cwd(): string | null
  /**
   * 官方侧边对话（`@deepseek-ai/dsh-client-ui-sidechat`）是否可用。
   * better-sidebar 0.35 起自己不再实现侧边对话，只渲染官方插件的会话。
   */
  officialAvailable?: () => boolean
  /**
   * 走官方入口：fork 一个侧边子会话并把文本预填进它的草稿。
   * 返回 false 表示官方插件/桥接暂不可用，调用方回退到旧路径。
   */
  askOfficial?: (text: string) => boolean
}

let deps: SideChatDeps | null = null

export function setSideChatDeps(next: SideChatDeps | null): void {
  deps = next
}

/** 侧边对话是否可用：装着 better-sidebar 且它确实暴露了 openTab。 */
export function sideChatAvailable(): boolean {
  if (deps?.officialAvailable?.() === true) return true
  const service = deps?.service() ?? null
  return service !== null && typeof service.openTab === 'function'
}

const INPUT_SELECTOR = [
  '[class*="sidechatComposerInput"]',
  '[class*="sidechatComposer"] textarea',
  '[class*="sidechatComposer"] [contenteditable="true"]',
].join(', ')

/** 写入受控 textarea：必须走原型上的 setter，否则 React 的值追踪不会触发 onChange。 */
function setTextareaValue(element: HTMLTextAreaElement, text: string): boolean {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
  if (setter === undefined) return false
  setter.call(element, text)
  element.dispatchEvent(new Event('input', { bubbles: true }))
  element.focus()
  element.selectionStart = text.length
  element.selectionEnd = text.length
  return true
}

function prefillWhenReady(text: string, deadline: number): void {
  const input = document.querySelector(INPUT_SELECTOR)
  if (input instanceof HTMLTextAreaElement) {
    setTextareaValue(input, text)
    return
  }
  if (input instanceof HTMLElement) {
    // contenteditable：走浏览器的插入管线，编辑器的状态机才能看见这次输入。
    input.focus()
    document.execCommand('insertText', false, text)
    return
  }
  if (Date.now() > deadline) {
    // 兜底：1.6 秒还没等到输入框（面板被禁用、宿主换了实现），至少让文字能用
    // —— 复制到剪贴板，用户手动粘一下，总比点了没反应好。
    void navigator.clipboard?.writeText(text).catch(() => {})
    return
  }
  window.setTimeout(() => prefillWhenReady(text, deadline), 80)
}

/**
 * 打开侧边对话并把文本带进去。
 * @returns 是否真的触发了（false 表示 better-sidebar 不可用或当前没有会话）。
 */
export function askInSideChat(raw: string): boolean {
  const text = raw.trim()
  if (deps === null || text === '') return false
  if (deps.askOfficial !== undefined && deps.askOfficial(text)) return true
  const service = deps.service()
  const sessionId = deps.sessionId()
  if (service === null || typeof service.openTab !== 'function' || sessionId === null) return false
  const cwd = deps.cwd()
  try {
    service.openTab({ type: 'sidechat' }, cwd === null ? { sessionId } : { sessionId, cwd })
  } catch {
    return false
  }
  prefillWhenReady(text, Date.now() + 1600)
  return true
}
