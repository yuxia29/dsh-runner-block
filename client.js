window.__ModuleLoader__.load({
  id: 'dsh-huakuai',
  factory(require) {
    const { createElement: h, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } = require('react');
    const { createPortal } = require('react-dom');
    const slot = 'conversation.input.model';
    const optionsSlot = 'conversation.input.model.options';
    const paneSlot = 'conversation.input.model.pane';
    const teamModule = '@deepseek-ai/dsh-client-ui-agent-team';
    const caption = new Map([['off', 'Off'], ['low', 'Low'], ['high', 'High'], ['max', 'Max']]);
    const effortOrder = [...caption.keys()];
    const nativeProviders = new Map([
      ['deepseek-account', { label: 'DeepSeek 账号', order: 0 }],
      ['deepseek-official', { label: 'DeepSeek API', order: 1 }],
    ]);
    const rangeKeys = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown']);
    const thumbSize = 31;
    const dockGap = 42;
    const holdMs = 1000;
    const holdHint = '继续按住即可启用';
    const progressProperty = '--dsh-hk-progress';
    const maxNotice = '消耗额度更快';
    const persistent = Symbol('持续');
    const modeHint = '持续模式 · 默认预算 24 小时，满 12 小时后按需续期，可能增加额度消耗。选择普通档可关闭。';

    function isTrusted(event) {
      return event.nativeEvent?.isTrusted === true;
    }

    function anchorNameFor(id) {
      return `--dsh-hk-${id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
    }

    // Only the keyed renderers below can add these markers. The host still
    // owns the recorded events, the trajectory view and all other messages.
    function hiddenReceipt(kind) {
      return h('span', { hidden: true, 'aria-hidden': true, 'data-dsh-hk-silent': kind });
    }

    // The host can supply diagnostics or older command receipts. Only display
    // messages from the small public vocabulary of this plugin's commands.
    const unavailable = '当前会话未提供持续任务工具，请使用标准模式新建会话。';
    const knownFailures = new Set([
      unavailable, '切换失败', '仅可在当前主会话切换持续模式。', '原推理档位无效。',
      '请先选择可用模型。', '当前宿主无法启用持续模式。', '请先开启持续模式。',
      '当前任务仍在运行，不能中途改写预算。', '用法 /persistent on | off | status | budget',
      '用法 /persistent budget <预算秒数> [续期间隔秒数]，间隔为 0 或省略时不续期。',
    ]);
    const statusParts = new Set([
      '持续模式已开启', '持续模式已关闭', '本轮运行中', '持续模式运行中，开始于 @',
      '下次提问起预算 #，满 #后在下一次模型请求时按需续期，总时长可超过单次预算，可能增加额度消耗',
      '下次提问起预算 #，固定截止时间，不续期，可能增加额度消耗',
      '预算 #，满 #后在下一次模型请求时按需续期，总时长可超过单次预算，已续期 * 次，已自动复核 * 次',
      '预算 #，固定截止时间，不续期，已续期 * 次，已自动复核 * 次',
      '当前 @，本轮截止 @', '当前时间暂不可用，本轮截止 @', '待办 * 项', '正在等待，预计在 @ 前唤醒',
      '目标仍在运行', '已唤醒，等待核对外部结果', '已保存本轮检查点', '已保留补充要求前的进展，待重新核对',
      '用户已暂停当前工作', '可以回答问题，不得继续执行或恢复等待，直至用户明确要求继续',
      '用户要求先审核', '仅做必要的只读核对并交付方案，使用 blocked 等待确认，禁止提前实施或自动复核',
      '正在等待用户明确审核通过', '可以回答问题，不要执行方案、重复询问或自动等待',
    ]);
    function safeStatus(text) {
      if (text === unavailable) return text;
      if (typeof text !== 'string' || text.length > 512 || /[@#*\p{Cc}\p{Cf}]/u.test(text) ||
          !/^(?:持续模式已开启|持续模式已关闭|持续模式运行中，开始于 |本轮运行中)/u.test(text)) return;
      const parts = text.replace(/。$/u, '').replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z/g, '@')
        .replace(/\d{1,10} (?:小时|秒)/gu, '#').replace(/\d{1,10}(?= (?:次|项))/gu, '*').split('。');
      if (parts.every(part => statusParts.has(part))) return text;
    }

    function PersistentReceipt({ node }) {
      const result = node.outcome;
      if (result?.kind !== 'error') return hiddenReceipt('switch');
      const text = knownFailures.has(result.text) ? result.text : '持续模式操作失败。';
      return h('div', { className: 'dsh-hk-receipt', role: 'alert' }, text);
    }

    // Keep an explicit status/budget answer available on the existing model
    // button while it is the last result. Never replay an old notification.
    function lastQuery(chat) {
      // 0.4 publishes ordered node keys and a keyed reader instead of legacy.
      // Resolve only the last command, never scan the loaded conversation.
      let node = chat.legacy?.nodes?.at(-1);
      if (!chat.legacy && chat.order?.length) {
        const last = chat.nodes?.get?.(chat.order.at(-1));
        if (last?.kind === 'command') node = last.data;
      }
      if (node?.kind !== 'command' || node.name !== 'persistent' || node.outcome?.kind !== 'success') return;
      if (typeof node.args === 'string' && node.args.length <= 64 &&
          /^(?:status|budget (?:default|\d{1,10}(?: \d{1,10})?))$/.test(node.args.trim().replace(/\s+/g, ' ')))
        return safeStatus(node.outcome.text);
    }

    function PersistentCheck({ block, phase, inspect }) {
      if (phase === 'result' && block.isError) {
        return h('div', { className: 'dsh-hk-receipt' }, '持续任务检查失败。',
          inspect && h('button', { type: 'button', onClick: () => inspect() }, '查看详情'));
      }
      return hiddenReceipt(block.parentCallId ? 'child-check' : 'check');
    }

    const ownSections = new Set(['dsh-huakuai:persistent', 'dsh-huakuai:budget',
      'dsh-huakuai:deadline', 'dsh-huakuai:recovery']);
    function mountPromptView(slots) {
      // Only wrap the stock, uncustomized rc.4 renderer. Keep unrelated
      // sections, notices and the original disclosure controls intact.
      const name = 'conversation.chat.node';
      const key = 'system-prompt';
      const stock = slots.entriesOfSlot(name).find(row => row.options.key === key);
      if (!stock?.component || stock.locale !== 'chat' || stock.inject || stock.children ||
          (stock.options.priority ?? 0) !== 0 ||
          (stock.module && stock.module !== '@deepseek-ai/dsh-client-ui-chat')) return;
      return slots.register({ name, key, priority: -10, locale: stock.locale }, function PromptView(props) {
        const { node } = props;
        const message = node.data.message;
        if (!Array.isArray(message?.changes)) return h(stock.component, props);
        const changes = message.changes.filter(change => !ownSections.has(change.name));
        if (changes.length === message.changes.length) return h(stock.component, props);
        if (!changes.length && !message.notices?.length) return null;
        const data = { ...node.data, message: { ...message, changes } };
        return h(stock.component, { ...props, node: { ...node, data } });
      });
    }

    function activeStart(chat) {
      const timeline = chat.timeline;
      const id = timeline?.turnOrder?.at(-1);
      const turn = timeline?.turns?.get?.(id);
      if (!turn || turn.end || !Number.isFinite(turn.start?.time)) return null;
      // Only human turns start this plugin. Never inspect message bodies.
      const first = chat.locations?.getStep?.(id, 1);
      if (!Array.isArray(first) || !first.some(key => ['user', 'steering'].includes(chat.nodes?.get?.(key)?.kind))) return null;
      return turn.start.time;
    }

    // Only inspect this plugin's live calls in the current turn. Settled
    // results, streaming argument fragments and other tools cannot set this.
    function resting(chat) {
      const turn = chat.timeline?.turnOrder?.at(-1);
      const calls = chat.legacy?.runningCalls;
      if (!Number.isInteger(turn)) return false;
      function isWait(call, depth) {
        if (!call || call.turn !== turn || call.kind || call.phase !== 'start') return false;
        if (call.name !== 'persistent_check') {
          return depth < 4 && Array.isArray(call.subCalls) && call.subCalls.some(item => isWait(item, depth + 1));
        }
        if (typeof call.argsRaw !== 'string' || call.argsRaw.length > 16384) return false;
        try {
          const args = JSON.parse(call.argsRaw);
          return args?.action === 'wait' && Number.isInteger(args.seconds) && args.seconds > 0 && args.seconds <= 43200;
        } catch { return false; }
      }
      if (Array.isArray(calls)) return calls.some(item => isWait(item, 0));
      // 0.4 keeps running and settled calls together, keyed by their step.
      const step = chat.timeline.turns?.get?.(turn)?.steps?.at(-1);
      if (step?.status !== 'open' || !Number.isInteger(step.step)) return false;
      const keys = chat.locations?.getStep?.(turn, step.step);
      return Array.isArray(keys) && keys.some(key => {
        const node = chat.nodes?.get?.(key);
        if (node?.kind !== 'tool-call') return false;
        const root = node.data?.root;
        return root?.step === step.step && isWait(root, 0);
      });
    }

    function elapsedLabel(seconds) {
      if (seconds < 60) return seconds + '秒';
      const hours = Math.floor(seconds / 3600);
      return (hours ? hours + '小时' : '') + Math.floor(seconds / 60) % 60 + '分' + seconds % 60 + '秒';
    }

    function WorkPill({ start, waiting }) {
      const [seconds, setSeconds] = useState(() => Math.max(0, Math.floor((Date.now() - start) / 1000)));
      useEffect(() => {
        let timer;
        function tick() {
          clearTimeout(timer);
          const ms = Math.max(0, Date.now() - start);
          setSeconds(Math.floor(ms / 1000));
          if (!document.hidden) timer = setTimeout(tick, 1000 - ms % 1000);
        }
        tick();
        document.addEventListener('visibilitychange', tick);
        return () => {
          clearTimeout(timer);
          document.removeEventListener('visibilitychange', tick);
        };
      }, [start]);
      return h('div', { className: 'dsh-hk dsh-hk-work', 'data-dsh-hk-work': '', role: 'status' },
        h('svg', { viewBox: '0 0 22 14', 'aria-hidden': true, focusable: false },
          h('path', { d: loop }), h('path', { d: loop, pathLength: 100 })),
        h('span', null, waiting ? '等待中' : '处理中'),
        h('span', { role: 'timer', 'aria-live': 'off' }, elapsedLabel(seconds)));
    }

    function WorkTurn({ sessionId, watchWork, start, paused, waiting }) {
      const [enabled, setEnabled] = useState(false);
      useEffect(() => watchWork(sessionId, setEnabled), [sessionId, watchWork]);
      return enabled && !paused ? h(WorkPill, { start, waiting: waiting || enabled === 'resting' }) : null;
    }

    function RunningWork({ sessionId, useChat, useSessionStatus, watchWork }) {
      const start = useChat(activeStart);
      const waiting = useChat(resting);
      const paused = useSessionStatus?.(snapshot => !!snapshot.get(sessionId)?.pendingInteraction);
      return start === null ? null : h(WorkTurn, { key: start, sessionId, start, watchWork, paused, waiting });
    }

    function WorkDock(props) {
      const { session, sessionId, useChat } = props;
      if (!session?.running || session.removed || session.subagent || typeof useChat !== 'function') return null;
      return h(RunningWork, { ...props, key: sessionId });
    }

    function commandPhase(entries) {
      const id = entries.find(item => item?.name === 'persistent')?.definitionId;
      return typeof id === 'string' ? /^dsh-huakuai\.persistent\.(armed|on|resting|off)$/.exec(id)?.[1] : undefined;
    }

    // Uniform angles slow the horizontal motion through both turns. Share one
    // transform animation across all particles, with no per-frame JS or layout.
    const orbitFrames = Array.from({ length: 49 }, (_, i) => {
      const angle = (i % 48) * Math.PI / 24;
      const x = Math.cos(angle).toFixed(6), y = Math.sin(angle).toFixed(6);
      return `${(100 * i / 48).toFixed(5)}% {translate:calc(var(--hk-rx) * ${x}) calc(var(--hk-ry) * ${y})}`;
    }).join('\n');

    const styles = `
      @property --dsh-hk-progress {
        syntax:"<number>";
        inherits:true;
        initial-value:0;
      }
      .dsh-hk {
        --hk-fg:var(--dsw-alias-label-primary,#1a263b);
        --hk-muted:var(--dsw-alias-label-secondary,#53617a);
        --hk-panel:var(--dsw-alias-bg-layer-2,#f7f9fe);
        --hk-edge:var(--dsw-alias-border-l2,#d9e0ef);
        --hk-focus:var(--dsw-focus-ring-color,#5382df);
        --hk-max-text:#8848ec;
        --hk-persist:#572b9f;
        box-sizing:border-box;
        min-width:0;
        color:var(--hk-fg);
        font:inherit;
      }
      [data-ds-dark-theme] .dsh-hk {--hk-max-text:#c6a3ff;--hk-persist:#c7a5ff}
      .dsh-hk * {box-sizing:border-box}
      .dsh-hk,.dsh-hk *,.dsh-hk *::before,.dsh-hk *::after {corner-shape:round}
      .dsh-hk-seat {position:relative;min-width:0}
      /* Collapse the host's row spacing as well as the receipt itself.
         A nested check must never hide its parent program or sibling tools. */
      [data-chat-flow-kind="command"]:has([data-dsh-hk-silent="switch"]),
      [data-chat-flow-kind="tool-call"]:has([data-dsh-hk-silent="check"]),
      [data-chat-call-id]:has(> [data-slot="tool.call.toolview"] > [data-dsh-hk-silent="child-check"]) {
        display:none!important;
      }
      .dsh-hk-receipt {font-size:13px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}
      .dsh-hk-receipt button {margin-left:4px;text-decoration:underline}
      .dsh-hk-work {
        display:flex;
        align-items:center;
        justify-content:center;
        align-self:center;
        width:max-content;
        max-width:100%;
        min-height:34px;
        margin:0 auto 1px;
        padding:6px 12px;
        gap:8px;
        border:1px solid #00000010;
        border-radius:999px;
        background:#fff;
        color:#1b1b1f;
        font:13px/20px var(--dsw-font-family,system-ui,sans-serif);
        white-space:nowrap;
        pointer-events:none;
        user-select:none;
      }
      .dsh-hk-work [role="timer"] {color:#6e6e73;font-variant-numeric:tabular-nums}
      .dsh-hk-work svg {display:block;width:16px;height:12px;flex:none;overflow:visible;
        fill:none;stroke:var(--hk-persist);stroke-width:1.85;stroke-linecap:round}
      .dsh-hk-work path:first-child {opacity:.46}
      .dsh-hk-work path:last-child {stroke-dasharray:21 79;animation:dsh-hk-work-loop 2s linear infinite}
      @keyframes dsh-hk-work-loop {to {stroke-dashoffset:-100}}
      [data-ds-dark-theme] .dsh-hk-work {background:var(--hk-panel);border-color:#ffffff20;color:var(--hk-fg)}
      [data-ds-dark-theme] .dsh-hk-work [role="timer"] {color:var(--hk-muted)}
      @media (prefers-reduced-motion:reduce) {
        .dsh-hk-work path:first-child {opacity:1}
        .dsh-hk-work path:last-child {display:none;animation:none}
      }
      @media (forced-colors:active) {
        .dsh-hk-work {border-color:CanvasText}
        .dsh-hk-work svg {stroke:CanvasText}
      }
      .dsh-hk-popup {
        --hk-popup-width:min(315px,calc(100vw - 24px));
        position:fixed;
        position-anchor:var(--hk-anchor);
        left:clamp(12px,calc(anchor(center,50vw) - var(--hk-popup-width) / 2),calc(100vw - 12px - var(--hk-popup-width)));
        right:auto;
        top:max(12px,var(--dsh-frame-overlay-top,12px));
        bottom:calc(anchor(top) + 8px);
        align-self:safe end;
        z-index:1105;
        margin:0;
        width:var(--hk-popup-width);
        height:max-content;
        max-height:min(390px,calc(100dvh - 28px));
        overflow:auto;
        padding:13px 14px 9px;
        border:1px solid var(--hk-edge);
        border-radius:16px;
        background:var(--hk-panel);
        box-shadow:var(--dsw-elevation-prominent,0 10px 32px #16234524);
        font-family:var(--dsw-font-family,system-ui,sans-serif);
      }
      .dsh-hk-popup[data-view="effort"] {overflow:visible}
      .dsh-hk .dsh-hk-trigger {
        display:flex;
        align-items:center;
        gap:5px;
        min-width:0;
        max-width: min(260px,52vw);
        height:28px;
        padding:0 6px 0 8px;
        border-radius:7px;
        color:var(--hk-muted);
        font-size:13px;
      }
      .dsh-hk-off-anchor {
        position:absolute;
        top:0;
        right:0;
        width:max-content;
        opacity:0;
        pointer-events:none;
      }
      .dsh-hk-trigger[aria-expanded=true] {background:var(--dsw-alias-interactive-bg-hover,#869ac426)}
      .dsh-hk-trigger > .dsh-hk-team-icon {width:16px;height:16px;color:#000}
      [data-ds-dark-theme] .dsh-hk-trigger > .dsh-hk-team-icon {
        filter:drop-shadow(0 0 .6px #fff) drop-shadow(0 0 .35px #fff);
      }
      .dsh-hk-trigger-name {
        display:var(--dsh-composer-model-text-display,inline);
        overflow:hidden;
        text-overflow:ellipsis;
        white-space:nowrap;
      }
      .dsh-hk-trigger-effort {display:var(--dsh-composer-model-text-display,inline);font-size:12px}
      .dsh-hk .dsh-hk-trigger[data-persistent] {
        border-radius:999px;
        color:var(--hk-fg);
        padding:0 9px;
      }
      .dsh-hk-trigger[data-persistent] .dsh-hk-trigger-effort {
        display:inline-block;color:var(--hk-persist);font-size:13px;flex:none;white-space:nowrap;
        animation:dsh-hk-reveal .22s ease-out;
      }
      @keyframes dsh-hk-reveal {
        from {opacity:.4;filter:blur(2px)}
        to {opacity:1;filter:blur(0)}
      }
      .dsh-hk-compact {display:var(--dsh-composer-model-icon-display,none)}
      .dsh-hk-expand,.dsh-hk-check {
        display:block;
        flex:none;
        fill:none;
        stroke:currentColor;
        stroke-linecap:round;
        stroke-linejoin:round;
      }
      .dsh-hk-expand {
        width:14px;
        height:14px;
        stroke-width:1;
        color:var(--dsw-alias-label-caption,#939eaf);
      }
      .dsh-hk-check {width:15px;height:15px;stroke-width:1.4}
      .dsh-hk-trigger[aria-expanded=true] .dsh-hk-expand {transform:rotate(180deg)}
      .dsh-hk-model-list {display:grid;gap:3px}
      .dsh-hk-model-heading {
        display:flex;
        align-items:center;
        gap:6px;
        margin:0 0 4px;
        font-size:14px;
        line-height:26px;
        font-weight:600;
        user-select:none;
      }
      .dsh-hk-popup button.dsh-hk-back {
        display:grid;
        place-items:center;
        flex:none;
        width:26px;
        height:26px;
        padding:0;
        border-radius:6px;
      }
      .dsh-hk-back .dsh-hk-expand {transform:rotate(90deg);color:inherit}
      .dsh-hk-model-group {margin:6px 0 1px;padding:0 5px;color:var(--hk-muted);font-size:11px}
      .dsh-hk-model-source-title {
        margin:10px 0 2px;
        padding:0 5px;
        color:var(--hk-fg);
        font-size:12px;
        font-weight:650;
      }
      .dsh-hk-model-list [data-dsh-hk-pick] {
        display:flex;
        align-items:center;
        justify-content:space-between;
        gap:10px;
        width:100%;
        padding:6px;
        border-radius:6px;
        text-align:start;
        font-size:13px;
      }
      .dsh-hk-model-list [aria-pressed=true] {background:var(--dsw-alias-interactive-bg-hover,#869ac426)}
      .dsh-hk-model-list span:first-child,.dsh-hk-model-name {
        overflow:hidden;
        text-overflow:ellipsis;
        white-space:nowrap;
      }
      .dsh-hk-empty,.dsh-hk-popup [role=alert] {margin:6px 0;font-size:12px;color:var(--hk-muted)}
      .dsh-hk-popup button.dsh-hk-model-name {
        max-width:100%;
        padding:2px 3px;
        border-radius:4px;
        color:var(--hk-muted);
        font-size:12px;
      }
      .dsh-hk-confirm {
        display:grid;
        gap:6px;
        margin-top:9px;
        padding:8px;
        border:1px solid var(--hk-edge);
        border-radius:7px;
        font-size:12px;
      }
      .dsh-hk-confirm p {margin:0;color:var(--hk-muted)}
      .dsh-hk-confirm-actions {display:flex;justify-content:flex-end;gap:4px}
      .dsh-hk-confirm-actions button {padding:4px 5px;border-radius:4px}
      .dsh-hk button {
        border:0;
        background:transparent;
        color:inherit;
        font:inherit;
        cursor:pointer;
      }
      .dsh-hk button:disabled {cursor:default;opacity:.52}
      .dsh-hk button:hover:not(:disabled) {
        background:var(--dsw-alias-interactive-bg-hover,#869ac426);
      }
      .dsh-hk button:focus-visible {
        outline:2px solid var(--hk-focus);
        outline-offset:1px;
      }
      .dsh-hk-head {
        --hk-level:var(--hk-fg);
        display:grid;
        grid-template-columns:28px minmax(0,1fr) 28px;
        align-items:start;
        gap:6px;
        min-height:30px;
      }
      .dsh-hk-value {
        color:var(--hk-level);
        display:block;
        background-position:100% 50%;
        font-size:19px;
        line-height:23px;
        font-weight:650;
      }
      .dsh-hk-meta {grid-area:1/2;min-width:0;text-align:center}
      .dsh-hk-head:is([data-effort="low"],[data-effort="high"]) {--hk-level:#2563c5}
      [data-ds-dark-theme] .dsh-hk-head:is([data-effort="low"],[data-effort="high"]) {--hk-level:#87a8ff}
      .dsh-hk-head[data-effort="max"] {--hk-level:var(--hk-max-text)}
      .dsh-hk-head[data-effort="persistent"] {--hk-level:var(--hk-persist);--hk-uncharged:#97939d;--hk-sweep:.38s ease-in-out}
      .dsh-hk-head[data-effort="persistent"] .dsh-hk-value {
        width:fit-content;margin-inline:auto;font-size:17px;font-weight:550;
        background:linear-gradient(90deg,var(--hk-level) 45%,var(--hk-uncharged) 55%) 0 50% / 225% 100%;
        background-clip:text;color:transparent;
        transition:background-position var(--hk-sweep);
      }
      .dsh-hk-head[data-holding] {
        --hk-uncharged:#99979f;
        --hk-remaining:calc((1 - var(--hk-charge,0)) * 100%);
      }
      .dsh-hk-head[data-holding] .dsh-hk-value {
        background-image:linear-gradient(90deg,var(--hk-level) 49%,var(--hk-uncharged) 51%);
        background-size:205% 100%;
        background-position:var(--hk-remaining) 50%;
        transition:none;
      }
      .dsh-hk-head[data-ready] :is(.dsh-hk-value,.dsh-hk-team-rest) {transition:none}
      .dsh-hk-popup[data-continuous] {border-radius:19px;padding:14px 15px 11px}
      .dsh-hk-popup[data-continuous] .dsh-hk-team {margin-left:-7px;margin-top:-3px}
      .dsh-hk-popup[data-continuous] .dsh-hk-native {margin-right:-5px;margin-top:-3px}
      .dsh-hk-popup[data-continuous] .dsh-hk-model-name {font-size:13px;line-height:18px}
      .dsh-hk-popup[data-continuous] .dsh-hk-native-icon {width:19px;height:19px;stroke-width:1.15}
      .dsh-hk-popup[data-continuous] .dsh-hk-team-toggle .dsh-hk-team-icon {width:20px;height:20px}
      .dsh-hk-max-notice {
        --hk-notice-blue:#2549cc;
        --hk-notice-purple:#7342d7;
        display:inline-block;
        color:transparent;
        background:linear-gradient(100deg,var(--hk-notice-blue),var(--hk-notice-purple) 35%,#5d53da 50%,var(--hk-notice-blue) 70%,var(--hk-notice-purple));
        background-size:240% 100%;
        background-clip:text;
        animation:dsh-hk-notice-flow 1.65s ease-in-out infinite alternate;
      }
      [data-ds-dark-theme] .dsh-hk-max-notice {--hk-notice-blue:#87a8ff;--hk-notice-purple:#d4a5ff}
      @keyframes dsh-hk-notice-flow {from {background-position:0 50%} to {background-position:100% 50%}}
      .dsh-hk-announcement {
        position:absolute;
        width:1px;
        height:1px;
        overflow:hidden;
        clip-path:inset(50%);
        white-space:nowrap;
      }
      .dsh-hk button.dsh-hk-restore {
        width:100%;
        min-height:32px;
        padding:4px 8px;
        text-align:start;
        border-radius:6px;
        font-size:13px;
      }
      .dsh-hk-tip-anchor {position:relative;display:inline-flex}
      .dsh-hk-head>.dsh-hk-team {grid-area:1/1;justify-self:start}
      .dsh-hk-head>.dsh-hk-native {grid-area:1/3;justify-self:end}
      .dsh-hk button.dsh-hk-team-toggle {
        display:grid;
        width:28px;
        height:28px;
        place-items:center;
        border-radius:8px;
        padding:0;
        color:var(--hk-muted);
      }
      .dsh-hk button.dsh-hk-team-toggle[aria-checked=true] {
        color:var(--hk-level);
      }
      .dsh-hk button.dsh-hk-team-toggle:hover:not(:disabled),.dsh-hk button.dsh-hk-team-toggle:focus-visible {
        background:var(--dsw-alias-interactive-bg-hover,#869ac426);
      }
      .dsh-hk-team-icon {display:block;flex:none;width:18px;height:18px;pointer-events:none}
      .dsh-hk-team-rest {fill:transparent;clip-path:inset(0)}
      .dsh-hk-head[data-effort="persistent"] .dsh-hk-team-rest {
        fill:var(--hk-uncharged);clip-path:inset(0 0 0 100%);transition:clip-path var(--hk-sweep);
      }
      .dsh-hk-head[data-holding] .dsh-hk-team-rest {
        clip-path:inset(0 0 0 calc(100% - var(--hk-remaining)));transition:none;
      }
      .dsh-hk-tip {
        --hk-tip-width:96px;
        display:none;
        position:fixed;
        z-index:5;
        inset:auto auto calc(anchor(top) + 5px) clamp(6px,calc(anchor(center) - var(--hk-tip-width) / 2),calc(100vw - 6px - var(--hk-tip-width)));
        position-try-fallbacks:flip-block;
        width:var(--hk-tip-width);
        padding:7px 10px;
        border:1px solid #ffffff17;
        border-radius:16px;
        background:#1b1e21;
        color:#fff;
        box-shadow:0 6px 18px #0004;
        line-height:1.4;
        white-space:nowrap;
        pointer-events:none;
      }
      .dsh-hk-tip strong,.dsh-hk-tip small {display:block}
      .dsh-hk-tip strong {font-size:13px;font-weight:600}
      .dsh-hk-tip small {color:#b1b1b1;font-size:11px}
      .dsh-hk-native .dsh-hk-tip {--hk-tip-width:104px;text-align:center}
      .dsh-hk-tip-anchor:hover .dsh-hk-tip,.dsh-hk-tip-anchor:has(button:focus-visible) .dsh-hk-tip {display:block}
      .dsh-hk-rail {
        position:relative;
        container-type:inline-size;
        height:39px;
        margin-top:7px;
        border-radius:20px;
        cursor:grab;
        touch-action:none;
        --hk-gap:0px;
        --hk-native-span:calc(100% - 22px - var(--hk-gap));
        --hk-step:calc(var(--dsh-hk-progress) * var(--hk-steps));
        --hk-thumb-x:calc(11px + var(--hk-native-span) * min(1,var(--hk-step) / max(1,var(--hk-max-stop)))
          + var(--hk-gap) * max(0,var(--hk-step) - var(--hk-max-stop)));
        --hk-persistent-mix:clamp(0,calc((var(--hk-step) - var(--hk-max-stop) - .62) / .38),1);
        --hk-thumb-size:${thumbSize}px;
        /* Start gathering dots as soon as the thumb is drawn toward infinity.
           The violet background still follows the original activation gate. */
        --hk-orbit-mix:clamp(0,calc((var(--hk-step) - var(--hk-max-stop) - .035) * 3.6),1);
        --hk-flow-mix:calc(1 - var(--hk-orbit-mix));
        --hk-max-mix:clamp(0,calc(var(--hk-step) - var(--hk-max-stop) + 1),1);
        transition:--dsh-hk-progress 100ms ease-out;
      }
      .dsh-hk-rail[data-with-dock] {
        --hk-gap:min(${dockGap}px,calc((100% - 22px) / var(--hk-steps)));
      }
      .dsh-hk-rail::before {
        content:"";
        position:absolute;
        inset:0 calc(11px - var(--hk-thumb-size) / 2);
      }
      .dsh-hk-lane {
        position:absolute;
        inset:6px 0;
        isolation:isolate;
        overflow:hidden;
        border-radius:999px;
      }
      .dsh-hk-lane::before {
        content:"";
        position:absolute;
        inset:0;
        border-radius:inherit;
        background:var(--hk-edge);
      }
      .dsh-hk-rail[data-with-dock] .dsh-hk-lane::before {
        right:calc(var(--hk-gap) - 2.5px);
      }
      .dsh-hk-fill {
        position:absolute;
        inset:0 auto 0 0;
        z-index:1;
        width:var(--hk-thumb-x);
        overflow:hidden;
        background:#0085ff;
        opacity:clamp(0,calc(var(--dsh-hk-progress) * 60),1);
      }
      .dsh-hk-fill [data-layer] {position:absolute;inset:0 auto 0 0;width:calc(100cqw - 11px)}
      /* The fill clips a fixed field. Dragging reveals the same dots on the
         same paths, even when the number of native stops changes. */
      /* Only the native stream ends at Max. Both gradient layers must extend
         to the dock while the circular thumb separates on the way back. */
      .dsh-hk-rail[data-with-dock] .dsh-hk-fill [data-layer="flow"] {
        width:calc(100cqw - 11px - min(${dockGap}px,(100cqw - 22px) / var(--hk-steps)));
      }
      .dsh-hk-fill [data-layer="flow"] {opacity:var(--hk-flow-mix)}
      .dsh-hk-fill [data-layer="max"] {
        opacity:var(--hk-max-mix);
        background:radial-gradient(ellipse 60% 225% at 70% 115%,#7529dc8c,transparent),
          linear-gradient(102deg,#3061ff,#3f31e6 35%,#641ace 73%,#6239e4);
      }
      .dsh-hk-fill [data-layer="max"]::before,.dsh-hk-fill [data-layer="max"]::after,
      .dsh-hk-fill [data-layer="persistent"]::before {
        content:"";position:absolute;inset:-110% -20%;pointer-events:none;
      }
      .dsh-hk-fill [data-layer="max"]::before {
        background:radial-gradient(ellipse 40% 68% at 50% 50%,#b4c5ffce,#8898ff9e 50%,transparent);
        animation:dsh-hk-sky 10.4s -2.3s infinite ease-in-out;
      }
      .dsh-hk-fill [data-layer="max"]::after {
        background:radial-gradient(ellipse 32% 75% at 50% 50%,#c897ffdc,#a459ff9c 46%,transparent);
        animation:dsh-hk-sheen 8.6s -1.2s infinite ease-in-out;
      }
      @keyframes dsh-hk-sky {
        0%,100% {transform:translate(-43%,7%);opacity:.22}
        34% {transform:translate(-26%,-9%);opacity:.92}
        60% {transform:translate(-12%,5%);opacity:.85}
        84% {transform:translate(-41%,18%);opacity:.36}
      }
      @keyframes dsh-hk-sheen {
        0%,100% {transform:translate(36%,13%);opacity:.9}
        32% {transform:translate(6%,-13%);opacity:.77}
        58% {transform:translate(19%,-22%);opacity:.35}
        83% {transform:translate(29%,6%);opacity:.87}
      }
      .dsh-hk-fill [data-layer="persistent"] {
        opacity:var(--hk-persistent-mix);
        background:radial-gradient(ellipse 39% 203% at 47% 100%,#9051e66a,transparent 90%),
          linear-gradient(105deg,#482c71,#34155b 65%,#4a2b73);
      }
      .dsh-hk-fill [data-layer="persistent"]::before {
        background:radial-gradient(ellipse 36% 74% at 50% 50%,#bf9af5ad,#ae88df6d 56%,transparent);
        animation:dsh-hk-glow 10.1s -1s infinite ease-in-out;
      }
      @keyframes dsh-hk-glow {
        0%,100% {transform:translate(-9%,23%);opacity:.52}
        26% {transform:translate(6%,8%);opacity:.93}
        47% {transform:translate(-12%,0);opacity:.94}
        74% {transform:translate(-30%,-17%);opacity:.52}
        89% {transform:translate(-17%,-21%);opacity:.48}
      }
      .dsh-hk-rail[data-fused] .dsh-hk-fill [data-layer="persistent"]::after,
      .dsh-hk-rail[data-split] .dsh-hk-fill [data-layer="flow"]::after {
        content:"";position:absolute;inset:0;
        background:linear-gradient(106deg,transparent 31%,#b885ff3d 42%,#fff3ff83 50%,#ead1ff29 57%,transparent 72%);
        animation:dsh-hk-wave .36s ease-out both;
      }
      @keyframes dsh-hk-wave {
        from {transform:translateX(68%);opacity:.9}
        to {transform:translateX(-75%);opacity:0}
      }
      .dsh-hk-infinity {
        position:absolute;left:calc(100% - var(--hk-diameter) * .275);top:calc(50% - 7px);
        width:calc(var(--hk-diameter) * .55);height:14px;fill:none;stroke:currentColor;stroke-width:1.55;
        stroke-linecap:round;stroke-linejoin:round;pointer-events:none;
        color:color-mix(in srgb,var(--hk-muted) 80%,var(--hk-panel));
      }
      .dsh-hk-infinity path:last-child {
        stroke:var(--hk-persist);stroke-dasharray:1 1;stroke-dashoffset:1;opacity:0;
        transition:stroke-dashoffset .22s ease-out,opacity .08s .14s;
      }
      .dsh-hk-rail[data-effort="persistent"] .dsh-hk-infinity path:last-child {
        stroke-dashoffset:0;opacity:1;transition:stroke-dashoffset .38s ease-in-out,opacity .04s;
      }
      .dsh-hk-rail[data-holding] .dsh-hk-infinity path:last-child {
        stroke-dashoffset:calc(1 - var(--hk-charge,0));opacity:1;transition:none;
      }
      .dsh-hk-rail[data-ready] .dsh-hk-infinity path:last-child {transition:none}
      .dsh-hk-stars {
        position:absolute;inset:0;container-type:size;
        pointer-events:none;
        /* Do not propagate live pointer coordinates into the animated dots. */
        --dsh-hk-progress:initial;
        --hk-step:initial;
        --hk-thumb-x:initial;
        --hk-flow-mix:initial;
        --hk-max-mix:initial;
        --hk-orbit-mix:initial;
        --hk-persistent-mix:initial;
      }
      .dsh-hk-star {
        position:absolute;left:-2px;top:calc(50% - 2px);
        width:4px;height:4px;
        /* Subpixel radii on a fixed square stay round at fractional DPI. */
        color:#fcfbff;
        background:radial-gradient(circle,currentColor calc(var(--hk-size) / 2 - .29px),
          transparent calc(var(--hk-size) / 2 + .29px));
        animation:dsh-hk-drift 1.9s var(--hk-delay) infinite linear,
          dsh-hk-twinkle 1.42s var(--hk-light) infinite ease-in-out;
      }
      [data-layer="flow"] .dsh-hk-star {
        top:calc(50% - 2px + var(--hk-y));
      }
      @keyframes dsh-hk-drift {
        from {transform:translateX(calc(100cqw + 2px))}
        to {transform:translateX(-2px)}
      }
      @keyframes dsh-hk-twinkle {0%,100% {opacity:.9} 50% {opacity:.36}}
      [data-layer="flow"] .dsh-hk-satellite {
        left:calc(9px + (100% - 11px) * var(--hk-stop));
        top:calc(50% - 2px);
        --hk-size:2.77px;
        opacity:.9;
        animation:dsh-hk-circle 1.667s var(--hk-delay) infinite linear;
      }
      @keyframes dsh-hk-circle {
        from {transform:rotate(0turn) translateX(7.7px)}
        to {transform:rotate(-1turn) translateX(7.7px)}
      }
      .dsh-hk-fill [data-layer="orbit"] {
        opacity:var(--hk-orbit-mix);
        width:calc(100cqw - 11px - var(--hk-thumb-size) / 2);
      }
      [data-layer="orbit"] .dsh-hk-stars {
        transform:translateX(-5%) scale(.74,.59);
        transition:transform .29s cubic-bezier(.2,.7,.3,1),opacity .25s;
      }
      [data-layer="orbit"] .dsh-hk-star {
        left:calc(50% - 2px);
        color:#fff9ff;
        /* The orbit uses the individual translate property so the inverse
           scale corrects the dot diameter without stretching its path. */
        transform:translate(var(--hk-offset-x),var(--hk-offset-y));
        scale:1.351 1.695;
        transition:transform .29s ease-out,scale .29s ease-out;
        animation:dsh-hk-orbit var(--hk-duration) var(--hk-delay) infinite linear,
          dsh-hk-twinkle 1.42s var(--hk-light) infinite ease-in-out;
      }
      .dsh-hk-rail[data-effort="persistent"] [data-layer="orbit"] .dsh-hk-stars {
        transform:none;opacity:.75;
      }
      .dsh-hk-rail[data-effort="persistent"] [data-layer="orbit"] .dsh-hk-star {
        transform:none;scale:none;
      }
      .dsh-hk-rail[data-drag]:not([data-near-dock]) [data-layer="orbit"] .dsh-hk-stars {
        content-visibility:hidden;
      }
      @keyframes dsh-hk-orbit {${orbitFrames}}
      .dsh-hk-rail[data-fused] [data-layer="orbit"] .dsh-hk-stars {
        animation:dsh-hk-scatter .94s ease-out;
      }
      @keyframes dsh-hk-scatter {
        from {opacity:.91}
        32% {opacity:.7}
        to {opacity:.75}
      }
      .dsh-hk-burst {
        position:absolute;
        top:50%;
        left:calc(11px + var(--hk-native-span));
        pointer-events:none;
        z-index:1;
      }
      .dsh-hk-burst i {
        position:absolute;
        width:3px;
        height:3px;
        border-radius:50%;
        background:#9380ee;
        animation:dsh-hk-spark .48s ease-out both;
      }
      @keyframes dsh-hk-spark {
        0% {opacity:0;transform:rotate(var(--hk-angle)) translateX(9px)}
        18% {opacity:.85}
        100% {opacity:0;transform:rotate(var(--hk-angle)) translateX(var(--hk-radius))}
      }
      .dsh-hk-tick {
        position:absolute;
        left:calc(11px + var(--hk-native-span) * var(--hk-stop));
        transform:translateX(-50%);
        top:calc(50% - 2px);
        width:4px;
        height:4px;
        border-radius:50%;
        background:var(--hk-muted);
        opacity:.65;
        transition:transform 150ms ease-out,opacity 150ms ease-out;
      }
      .dsh-hk-tick[data-hovered] {transform:translateX(-50%) scale(1.8);opacity:1}
      .dsh-hk-thumb {
        --hk-diameter:var(--hk-thumb-size);
        --hk-surface:var(--dsw-alias-bg-layer-2,#fff);
        --hk-rim:var(--dsw-alias-border-l2,#dddbe1);
        position:absolute;
        left:var(--hk-thumb-x);
        right:11px;
        top:0;bottom:0;margin-block:auto;z-index:1;
        height:var(--hk-diameter);
        pointer-events:none;
        transition:height .15s ease-out;
      }
      .dsh-hk-rail[data-with-dock] .dsh-hk-thumb {
        --hk-diameter:clamp(14px,calc((100cqw - 22px) * .76 / var(--hk-steps)),var(--hk-thumb-size));
      }
      .dsh-hk-rail:is([data-thumb-hover],[data-drag]) .dsh-hk-thumb {
        height:calc(var(--hk-diameter) * 1.15);
      }
      .dsh-hk-thumb::before,.dsh-hk-rail[data-with-dock] .dsh-hk-thumb::after {
        content:"";position:absolute;left:0;top:50%;
        transform:translate(-50%,-50%);height:100%;aspect-ratio:1;
        box-sizing:border-box;border:.7px solid var(--hk-rim);border-radius:50%;
        background:var(--hk-surface);box-shadow:0 1px 3px #1c0d3217;
      }
      .dsh-hk-rail[data-with-dock] .dsh-hk-thumb::after {
        left:100%;height:var(--hk-diameter);z-index:-1;
        background:var(--dsw-alias-bg-layer-2,#fff);
        border-color:var(--dsw-alias-border-l2,#dddbe1);
      }
      .dsh-hk-thumb:has(.dsh-hk-skin[d])::before,
      .dsh-hk-rail[data-with-dock] .dsh-hk-thumb:has(.dsh-hk-skin[d])::after {display:none}
      .dsh-hk-glass {
        position:absolute;left:100%;top:50%;
        width:1px;height:1px;overflow:visible;transform-origin:0 0;
        fill:var(--hk-surface);stroke:var(--hk-rim);stroke-width:.7;
        filter:drop-shadow(0 1px 1.55px #1c0d3219);
      }
      .dsh-hk-rail[data-fused] .dsh-hk-glass {
        animation:dsh-hk-pop .26s ease-out;
      }
      @keyframes dsh-hk-pop {
        0%,100% {transform:scale(1)}
        29% {transform:scale(1.24)}
        66% {transform:scale(.97)}
      }
      .dsh-hk-rail:not([data-pointer-focus]):has(.dsh-hk-range:focus-visible) .dsh-hk-thumb {
        --hk-surface:color-mix(in srgb,var(--hk-focus) 16%,var(--hk-panel));
        --hk-rim:var(--hk-focus);
      }
      .dsh-hk-rail[data-tap] {
        transition-duration:205ms;
        transition-timing-function:cubic-bezier(.22,.72,.28,1);
      }
      .dsh-hk-rail[data-with-dock]:is([data-effort="persistent"],:has(.dsh-hk-skin[d])) {
        transition-timing-function:cubic-bezier(.37,.06,.29,1);
      }
      .dsh-hk-rail[data-drag] {transition:none}
      .dsh-hk-rail[data-ready] {transition:--dsh-hk-progress .15s cubic-bezier(.37,.06,.29,1)}
      .dsh-hk-range {
        position:absolute;
        inset:0;
        width:100%;
        height:100%;
        margin:0;
        opacity:0;
        pointer-events:none;
      }
      .dsh-hk-rail[data-drag] {cursor:grabbing}
      .dsh-hk-rail[data-node-hover] {cursor:pointer}
      .dsh-hk-rail:has(.dsh-hk-range:disabled) {cursor:default}
      .dsh-hk-head button[data-dsh-hk-native] {
        display:grid;
        place-items:center;
        width:28px;height:28px;border-radius:8px;color:var(--hk-muted);padding:0
      }
      .dsh-hk-native-icon {
        display:block;width:16px;height:16px;fill:none;stroke:currentColor;
        stroke-width:1.35;stroke-linecap:round;stroke-linejoin:round;
      }
      @media (prefers-reduced-motion:reduce) {
        .dsh-hk-star,.dsh-hk-burst,.dsh-hk-fill [data-layer]::after {display:none;animation:none!important}
        .dsh-hk-rail,.dsh-hk-tick,.dsh-hk-thumb,.dsh-hk-infinity path,.dsh-hk-team-rest,.dsh-hk-value {transition:none!important}
        .dsh-hk .dsh-hk-max-notice,.dsh-hk .dsh-hk-glass,
        .dsh-hk .dsh-hk-stars,.dsh-hk .dsh-hk-trigger-effort,
        .dsh-hk .dsh-hk-fill [data-layer]::before {animation:none!important}
        .dsh-hk .dsh-hk-stars,.dsh-hk .dsh-hk-star {transition:none!important}
      }
      @media (forced-colors:active) {
        .dsh-hk-infinity {color:CanvasText}
        .dsh-hk-infinity path:last-child {stroke:Highlight}
        .dsh-hk-lane::before {outline:1px solid CanvasText;outline-offset:-1px}
        .dsh-hk .dsh-hk-glass {fill:Canvas;stroke:CanvasText;filter:none;forced-color-adjust:none}
        .dsh-hk-rail:has(.dsh-hk-range:focus-visible) .dsh-hk-glass {stroke:Highlight;stroke-width:2}
        .dsh-hk-head[data-effort="persistent"] .dsh-hk-value {background:none;color:CanvasText}
        .dsh-hk .dsh-hk-trigger > .dsh-hk-team-icon {color:ButtonText;filter:none}
        .dsh-hk-team-rest {display:none}
        .dsh-hk-tick {background:CanvasText;forced-color-adjust:none}
        .dsh-hk-max-notice {color:CanvasText;background:none}
      }
    `;

    function Mark({ checked = false }) {
      // Chevron path follows the rc.5 native icon geometry from ui-primitives/src/icons/artwork.ts.
      return h('svg', {
        className: checked ? 'dsh-hk-check' : 'dsh-hk-expand',
        viewBox: '0 0 16 16', 'aria-hidden': true, focusable: false,
      }, h('path', {
        d: checked ? 'M2.7 8.6 6.3 12 13.3 3.7' : 'M4 6L7.29289 9.29289C7.68342 9.68342 8.31658 9.68342 8.70711 9.29289L12 6',
      }));
    }

    function labelText(name, fallback) {
      if (typeof name !== 'string' || name.length > 128) return fallback;
      const text = name.replace(/[\p{Cc}\p{Cf}\p{Cs}\u2028\u2029]/gu, '').trim();
      const check = text.normalize('NFKC');
      if (!text || /[@=\\]|:\/\/|%[\da-f]{2}|\/(?:users|home)\/|(?:api[._ -]?key|secret|token|password|cookie|authorization|session|sid|密[码钥]|口令|令牌)\s*:\s*\S/iu.test(check) ||
          /(?:^|[^a-z0-9])(?:sk-|gh[pousr]_|github_pat_|glpat-|xox[baprs]-|bearer\s+)[\w.-]{6,}|(?:^|\D)1[3-9]\d[ -]?\d{4}[ -]?\d{4}(?:\D|$)/iu.test(check))
        return fallback;
      return text;
    }

    // DSH records slash commands. Send a different comparison value each
    // time instead of copying a provider's custom effort ID into the event.
    async function restoreReference(old) {
      const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
      const salt = hex(window.crypto.getRandomValues(new Uint8Array(12)));
      const input = new TextEncoder().encode(salt + '\0' + old);
      const digest = await window.crypto.subtle.digest('SHA-256', input);
      return salt + '.' + hex(new Uint8Array(digest));
    }

    function isRouteId(value) {
      return typeof value === 'string' && value.length > 0;
    }

    function modelSnapshot(store) {
      const snapshots = new WeakMap();
      const catalogs = new WeakMap();
      function selectionOf(selection) {
        if (!isRouteId(selection?.provider) || !isRouteId(selection?.model)) return null;
        return {
          provider: selection.provider, model: selection.model,
          reasoningEffort: isRouteId(selection.reasoningEffort) ? selection.reasoningEffort : undefined,
        };
      }
      return () => {
        const source = store.getSnapshot();
        if (snapshots.has(source)) return snapshots.get(source);
        const catalog = source.groups;
        let groups = catalogs.get(catalog);
        if (!groups) {
          groups = (Array.isArray(catalog) ? catalog : []).filter(group => isRouteId(group?.id) && Array.isArray(group.models)).map(group => ({
            id: group.id, name: labelText(group.name, '未命名提供商'),
            models: group.models.filter(option => isRouteId(option?.id)).map(option => {
              const raw = option.reasoning;
              const reasoning = Array.isArray(raw?.efforts) ? {
                defaultEffort: isRouteId(raw.defaultEffort) ? raw.defaultEffort : undefined,
                efforts: raw.efforts.filter(level => isRouteId(level?.id)).map(level => ({
                  id: level.id, name: labelText(level.name, '自定义档位'),
                })),
              } : undefined;
              return { id: option.id, name: labelText(option.name, '未命名模型'), reasoning };
            }),
          }));
          if (Array.isArray(catalog)) catalogs.set(catalog, groups);
        }
        // Diagnostics, task contents, and provider connection settings are outside the UI contract.
        const snapshot = {
          groups, current: selectionOf(source.current), pending: selectionOf(source.pending),
          loading: source.status === 'loading',
        };
        snapshots.set(source, snapshot);
        return snapshot;
      };
    }

    function getModel(state, mode = null) {
      const current = state.current;
      if (!current) return null;
      const model = state.groups.find(group => group.id === current.provider)
        ?.models.find(candidate => candidate.id === current.model);
      const reasoning = model?.reasoning;
      if (!Array.isArray(reasoning?.efforts) || reasoning.efforts.length === 0) return null;
      const entries = new Map();
      if (reasoning.defaultEffort === undefined) entries.set(undefined, '默认');
      for (const entry of reasoning.efforts) {
        if (typeof entry?.id === 'string' && entry.id) {
          entries.set(entry.id, caption.get(entry.id) ?? entry.name);
        }
      }
      const ids = [...entries.keys()];
      if (ids.length > 0 && ids.every(id => caption.has(id))) {
        ids.sort((a, b) => effortOrder.indexOf(a) - effortOrder.indexOf(b));
      }
      const effort = current.reasoningEffort ?? reasoning.defaultEffort;
      if (!entries.has(effort)) return null;
      const maximum = ids.at(-1);
      // The extra stop is local UI state, never a provider reasoningEffort.
      if (mode !== null && ids.length > 1 && maximum !== undefined && maximum !== 'off') {
        ids.push(persistent);
        entries.set(persistent, '持续');
      }
      return {
        provider: current.provider,
        model: current.model,
        ids,
        entries,
        effort: mode && entries.has(persistent) ? persistent : effort,
        maximum,
        nativeEffort: effort,
        defaultEffort: reasoning.defaultEffort,
      };
    }

    // DSH 0.4.0-rc.1, ui-primitives/src/client/icons/artwork.ts, agents-outline
    // (MIT, DeepSeek). The filled variant keeps the eyes and gap transparent.
    const teamSilhouette = [
      'M5.75 2.85V1.8a.65.65 0 0 1 1.3 0v1.05H8.4a2.35 2.35 0 0 1 2.35 2.35v1.7A2.35 2.35 0 0 1 8.4 9.25h-4A2.35 2.35 0 0 1 2.05 6.9V5.2A2.35 2.35 0 0 1 4.4 2.85Z',
      'M4.1 6.05a.82.82 0 1 0 1.64 0 .82.82 0 1 0-1.64 0Z M7.06 6.05a.82.82 0 1 0 1.64 0 .82.82 0 1 0-1.64 0Z',
      'M1.55 13.65c.11-2.28 2.04-3.38 4.85-3.38s4.74 1.1 4.85 3.38q.03.7-.71.7H2.26q-.74 0-.71-.7Z',
      'M11.74 3.98h.47c1.13 0 1.8.72 1.8 1.82v1.63c0 1.1-.67 1.82-1.8 1.82h-.67q.47-.85.47-2.1V5.34q0-.77-.27-1.36Z',
      'M11.56 10.58c1.8.3 2.83 1.42 2.89 3.07q.03.7-.69.7H12.4q.17-2.19-1.11-3.4-.29-.43.27-.37Z',
    ].join(' ');

    function TeamIcon({ filled, inPanel = false }) {
      const icon = {
        className: 'dsh-hk-team-icon', 'data-dsh-hk-team-icon': filled ? 'filled' : 'outline',
        viewBox: '0 0 16 16', 'aria-hidden': true, focusable: false,
      };
      if (filled) return h('svg', { ...icon, fill: 'currentColor', fillRule: 'evenodd' },
        h('path', { d: teamSilhouette }),
        inPanel && h('path', { className: 'dsh-hk-team-rest', d: teamSilhouette }),
      );
      return h('svg', {
        ...icon, fill: 'none', stroke: 'currentColor', strokeWidth: 1.12, strokeLinecap: 'round', strokeLinejoin: 'round',
      },
        h('rect', { x: 2.6, y: 3.35, width: 7.6, height: 5.4, rx: 1.8 }),
        h('path', { d: 'M6.4 3.35v-1.5M2.15 13.85c0-2.4 1.85-3.4 4.25-3.4s4.25 1 4.25 3.4' }),
        h('path', { d: 'M11.95 4.45h.2q1.25 0 1.25 1.25v1.8q0 1.25-1.25 1.25h-.2M11.9 10.95q1.88.58 1.95 2.9' }),
        h('circle', { cx: 5.05, cy: 6.05, r: .68, stroke: 'none', fill: 'currentColor' }),
        h('circle', { cx: 7.75, cy: 6.05, r: .68, stroke: 'none', fill: 'currentColor' }),
      );
    }

    function TeamSwitch({ enabled, disabled, needsDisableConfirmation, teamActions, reportFailure, close, setPending }) {
      const tooltipId = useId();
      const anchorName = anchorNameFor(tooltipId);
      const saving = useRef(false);
      async function toggle(event) {
        if (!isTrusted(event) || disabled || saving.current) return;
        try {
          const actions = teamActions();
          if (!actions) throw new Error('Native team control unavailable');
          if (enabled && needsDisableConfirmation) {
            if (typeof actions.requestDisableConfirmation !== 'function') {
              throw new Error('Native team confirmation unavailable');
            }
            close();
            actions.requestDisableConfirmation();
            return;
          }
          saving.current = true;
          setPending(true);
          const failure = await actions.selectTeamMode(!enabled);
          if (failure !== null) reportFailure('未能保存智能体团队状态，请重试。');
        } catch {
          reportFailure('无法操作智能体团队，请重试或切回原生样式。');
        } finally {
          if (saving.current) setPending(false);
          saving.current = false;
        }
      }
      return h('span', { className: 'dsh-hk-team dsh-hk-tip-anchor', style: { anchorName } },
        h('button', {
          type: 'button', role: 'switch', className: 'dsh-hk-team-toggle', 'data-dsh-hk-team': '',
          'aria-label': '智能体团队', 'aria-checked': enabled, 'aria-describedby': tooltipId,
          disabled, onClick: toggle,
        }, h(TeamIcon, { filled: enabled, inPanel: true })),
        h('span', { className: 'dsh-hk-tip', id: tooltipId, role: 'tooltip', style: { positionAnchor: anchorName } },
          h('strong', null, '智能体团队'), h('small', null, enabled ? '开启' : '关闭'),
        ),
      );
    }

    // Positions across one repeat of the recorded leftward stream. Each triple
    // gives a phase, height in 15-degree increments and diameter in CSS pixels.
    const stream = [
      [0, 0, 1.45], [.056, -4, 1.32], [.146, -3, 2.52], [.202, 5, 2.8],
      [.236, -2, 2.62], [.292, 6, 1.7], [.382, 5, 1.39], [.438, -3, 2.19],
      [.472, 4, 2.72], [.528, -4, 2.77], [.584, 0, 2.01], [.618, -5, 2.49],
      [.674, 1, 1.6], [.764, 2, 1.48], [.82, 2, 2.34], [.854, 3, 2.72], [.91, 1, 2.76],
    ].map(([phase, height, size], i) => h('i', {
      key: i, className: 'dsh-hk-star',
      style: {
        '--hk-y': `${(7.45 * Math.sin(height * Math.PI / 12)).toFixed(2)}px`,
        '--hk-size': `${size}px`,
        '--hk-delay': `-${1.9 * (1 - phase)}s`,
        '--hk-light': `-${1.42 * (1.14 - phase)}s`,
      },
    }));

    function flowStars(stops) {
      // Each passed detent carries one counterclockwise point. The current
      // detent is already covered by the thumb, so omit the final one.
      return h('span', { className: 'dsh-hk-stars', 'aria-hidden': true },
        ...stream, ...Array.from({ length: stops }, (_, i) => h('i', {
          key: `stop-${i}`, className: 'dsh-hk-star dsh-hk-satellite',
          style: { '--hk-stop': i / stops, '--hk-delay': `-${1.667 * ((.31 + i * .382) % 1)}s` },
        })),
      );
    }

    const orbitStars = h('span', { className: 'dsh-hk-stars', 'aria-hidden': true },
      ...Array.from({ length: 35 }, (_, i) => {
        // Linked radii leave a clear centre. Independent speeds and phases
        // give small, changing clusters instead of a moving dotted outline.
        const radius = .50 + .50 * ((i * 17) % 35) / 34;
        const duration = 2.8 + 2.95 * ((i * 13) % 35) / 34;
        const phase = (i * .618034 + .23 + .066 * Math.sin(i * 2.58)) % 1;
        const size = 1.17 + 1.72 * (.5 + .5 * Math.cos(i * 2.19)) ** .72;
        return h('i', {
          key: i, className: 'dsh-hk-star',
          style: {
            '--hk-rx': `${(48.1 * radius).toFixed(3)}cqw`,
            '--hk-ry': `${(46.1 * radius).toFixed(3)}cqh`,
            '--hk-size': `${size.toFixed(2)}px`,
            '--hk-offset-x': `${(3.2 * Math.cos(i * 1.62)).toFixed(2)}cqw`,
            '--hk-offset-y': `${(11.5 * Math.sin(i * 4.12)).toFixed(2)}cqh`,
            '--hk-duration': `${duration.toFixed(3)}s`,
            '--hk-delay': `-${(duration * phase).toFixed(4)}s`,
            '--hk-light': `-${(i * .141 % 1.42).toFixed(3)}s`,
          },
        });
      }),
    );

    const loop = 'M11 7C8.8 4.8 7.3 3 5.2 3a4 4 0 1 0 0 8C9.4 11 12.4 3 16.8 3a4 4 0 1 1 0 8C14.7 11 13.2 9.2 11 7Z';
    const infinityMark = h('svg', { viewBox: '0 0 22 14', className: 'dsh-hk-infinity', 'data-infinity': '', 'aria-hidden': true },
      h('path', { d: loop }), h('path', { d: loop, pathLength: 1 }));
    const liquid = h('svg', { className: 'dsh-hk-glass', 'aria-hidden': true, focusable: false },
      h('path', { className: 'dsh-hk-skin' }));

    // Local origin is the fixed infinity mark. Join two outer arcs with mirrored
    // tangent curves, so there is no internal edge as the two discs overlap.
    function joinedOutline(distance, radius) {
      const rest = Math.min(thumbSize / 2, radius);
      const reach = radius + rest + Math.min(4, rest / 4);
      if (distance >= reach) return '';
      if (distance < .1) {
        return `M${-rest} 0a${rest} ${rest} 0 1 0 ${rest * 2} 0a${rest} ${rest} 0 1 0 ${-rest * 2} 0Z`;
      }
      const t = distance / reach;
      const a = rest + (radius - rest) * Math.min(1, t * 2);
      const b = rest * (1 - .064 * Math.sin(Math.PI * t));
      const cos = t ** 2.5;
      const sin = Math.sqrt(1 - cos * cos);
      const x = -distance + a * cos, y = a * sin;
      const u = -b * cos, v = b * sin;
      const handle = Math.min(v * .93, (u - x) * .41 / sin);
      const dx = handle * sin, dy = handle * cos;
      return `M${x} ${-y}C${x + dx} ${dy - y} ${u - dx} ${dy - v} ${u} ${-v}` +
        `A${b} ${b} 0 1 1 ${u} ${v}C${u - dx} ${v - dy} ${x + dx} ${y - dy} ${x} ${y}` +
        `A${a} ${a} 0 1 1 ${x} ${-y}Z`;
    }

    // Keep the current phase when changing speed. The stream, twinkle and
    // activation clock all run independently of the orbital motion.
    function spinOrbit(field, rate) {
      for (const animation of field?.getAnimations?.({ subtree: true }) ?? []) {
        if (animation.animationName === 'dsh-hk-orbit') animation.updatePlaybackRate?.(rate);
      }
    }

    // The span runs from the moving thumb to the fixed dock. Observe only its
    // painted size, including CSS transitions. No timers, React updates or writes
    // to the observed box, and no animation loop while the slider is stationary.
    function watchOutline(rail) {
      const thumb = rail?.querySelector('.dsh-hk-thumb');
      const skin = thumb?.querySelector('.dsh-hk-skin');
      if (!skin || !window.ResizeObserver) return;
      const orbit = rail.querySelector('[data-layer="orbit"] .dsh-hk-stars');
      let atEnd;
      const observer = new window.ResizeObserver(([{ contentRect: { width, height } }]) => {
        if (height <= 0) return;
        const outline = joinedOutline(width, height / 2);
        if (outline) {
          if (skin.getAttribute('d') !== outline) skin.setAttribute('d', outline);
        } else if (skin.hasAttribute('d')) skin.removeAttribute('d');
        // A little motion around the end stop must not replay the pulse. Sweep
        // back only once the blue layer is visible under the parting discs.
        if (atEnd === undefined) atEnd = width < .1;
        else if (!atEnd && width < .1) {
          rail.removeAttribute('data-split');
          rail.setAttribute('data-fused', '');
          atEnd = true;
          const pulse = orbit?.getAnimations?.().find(a => a.animationName === 'dsh-hk-scatter');
          if (pulse) {
            spinOrbit(orbit, 1.55);
            // Splitting the dock or closing the popup cancels this animation.
            pulse.finished.then(() => spinOrbit(orbit, 1), () => {});
          }
        } else if (atEnd && width >= Math.min(20, height * .6)) {
          rail.removeAttribute('data-fused');
          rail.setAttribute('data-split', '');
          atEnd = false;
        }
      });
      observer.observe(thumb);
      return () => {
        observer.disconnect();
        rail.removeAttribute('data-fused');
        rail.removeAttribute('data-split');
      };
    }

    const burstSparks = Array.from({ length: 10 }, (_, spark) => h('i', {
      key: spark,
      style: { '--hk-angle': `${spark * 36}deg`, '--hk-radius': `${22 + spark % 3 * 3}px` },
    }));

    function NativeStyleButton({ onClick }) {
      const tooltipId = useId();
      const anchorName = anchorNameFor(tooltipId);
      return h('span', { className: 'dsh-hk-native dsh-hk-tip-anchor', style: { anchorName } },
        h('button', {
          type: 'button', 'data-dsh-hk-native': '',
          'aria-label': '切回原生样式', 'aria-describedby': tooltipId,
          onClick: event => { if (isTrusted(event)) onClick(); },
        }, h('svg', {
          className: 'dsh-hk-native-icon', viewBox: '0 0 16 16',
          'aria-hidden': true, focusable: false,
        }, h('path', { d: 'M2.7 6.4a5.5 5.5 0 1 1-.1 3.1M2.5 3v3.6h3.6' }))),
        h('span', { className: 'dsh-hk-tip', id: tooltipId, role: 'tooltip', style: { positionAnchor: anchorName } },
          h('strong', null, '切回原生样式'),
        ),
      );
    }

    function PanelBody({ model, directory, state, mode, select, locked, reportFailure, team, modelName, showModels, showNative }) {
      const input = useRef(null);
      const rail = useRef(null);
      const heading = useRef(null);
      const gesture = useRef(null);
      const paintedDrag = useRef(false);
      const saving = useRef(false);
      const [submission, setSubmission] = useState(null);
      const [pointerFocus, setPointerFocus] = useState(false);
      const submitting = submission !== null;
      const pendingMax = useRef(false);
      const cueSequence = useRef(0);
      const [draft, setDraft] = useState(null);
      const [maxCue, setMaxCue] = useState(null);
      const [hoveredNode, setHoveredNode] = useState(null);
      const [nodeTravel, setNodeTravel] = useState(false);
      const signature = useMemo(() => JSON.stringify([model.provider, model.model, model.ids, model.nativeEffort, mode]), [model, mode]);
      const last = model.ids.length - 1;
      const hasPersistent = model.ids[last] === persistent;
      const maxIndex = hasPersistent ? last - 1 : last;
      const denominator = Math.max(1, last);
      const currentStars = useMemo(() => maxIndex > 0 && flowStars(maxIndex), [maxIndex]);
      const pending = state.pending?.provider === model.provider && state.pending?.model === model.model;
      const pendingEffort = pending ? state.pending.reasoningEffort ?? model.defaultEffort : model.effort;
      // The native effort and /persistent command settle separately. Keep the
      // released target on the rail while the composer reflects confirmed state.
      const requestedIndex = submission?.modeChange ? model.ids.indexOf(submission.effort) : -1;
      const savedIndex = requestedIndex >= 0 ? requestedIndex : Math.max(0, model.ids.indexOf(pendingEffort));
      const dragging = !locked && !state.pending && draft?.signature === signature;
      const hold = dragging ? draft.hold : null;
      const ready = dragging && draft.ready;
      const position = dragging ? gesture.current?.position ?? draft.position : savedIndex / denominator;
      const index = dragging ? Math.round(position * last) : savedIndex;
      const effort = model.ids[index];
      const name = model.entries.get(effort);
      const effortAttr = effort === persistent ? 'persistent' : caption.has(effort) ? effort : undefined;
      const blocked = locked || state.pending != null;
      const noticeShowing = !hold && maxCue !== null && index === maxIndex;

      useLayoutEffect(() => hasPersistent ? watchOutline(rail.current) : undefined, [hasPersistent]);
      // Holding can start without a geometry change at the end of a drag.
      const orbitRate = !hasPersistent ? 0 : hold ? 1.23 : effort === persistent ? 1 : .36;
      useLayoutEffect(() => {
        if (orbitRate) spinOrbit(rail.current?.querySelector('[data-layer="orbit"] .dsh-hk-stars'), orbitRate);
      }, [orbitRate]);
      // React may see identical start/end values after a cancelled drag. Always
      // hand the inline style back to the confirmed state in that case too.
      useLayoutEffect(() => {
        if (dragging || !paintedDrag.current) return;
        paintedDrag.current = false;
        rail.current?.style.setProperty(progressProperty, position);
      }, [dragging, position]);

      // The heading, active team icon and infinity mark share the release clock.
      // Only this gesture can finish its hold. No frame callback runs at rest.
      useLayoutEffect(() => {
        if (!hold) return;
        const head = heading.current;
        const ink = rail.current?.querySelector('.dsh-hk-infinity path:last-child');
        let first, frame;
        function paint(now) {
          const active = gesture.current;
          if (active?.hold !== hold || document.visibilityState === 'hidden') return;
          first ??= now;
          const charge = Math.min(1, (now - first) / holdMs);
          head.style.setProperty('--hk-charge', charge);
          ink?.style.setProperty('--hk-charge', charge);
          if (charge < 1) {
            frame = requestAnimationFrame(paint);
            return;
          }
          active.ready = true;
          active.position = 1;
          setDraft({ signature, position: 1, ready: true });
        }
        frame = requestAnimationFrame(paint);
        return () => {
          cancelAnimationFrame(frame);
          head.style.removeProperty('--hk-charge');
          ink?.style.removeProperty('--hk-charge');
        };
      }, [hold]);

      function cancelGesture() {
        const active = gesture.current;
        if (!active) return;
        gesture.current = null;
        pendingMax.current = false;
        setDraft(null);
        setMaxCue(null);
        if (active.target.hasPointerCapture?.(active.id)) active.target.releasePointerCapture(active.id);
      }

      useLayoutEffect(() => {
        if (blocked || gesture.current?.signature !== signature) cancelGesture();
      }, [blocked, signature]);
      useEffect(() => {
        const visibilityChanged = () => { if (document.visibilityState === 'hidden') cancelGesture(); };
        const invalidate = () => { if (gesture.current) gesture.current.rect = null; };
        const resize = window.ResizeObserver && new window.ResizeObserver(invalidate);
        if (rail.current) resize?.observe(rail.current);
        window.addEventListener('resize', invalidate);
        window.addEventListener('scroll', invalidate, true);
        window.addEventListener('blur', cancelGesture);
        document.addEventListener('visibilitychange', visibilityChanged);
        return () => {
          resize?.disconnect();
          window.removeEventListener('resize', invalidate);
          window.removeEventListener('scroll', invalidate, true);
          window.removeEventListener('blur', cancelGesture);
          document.removeEventListener('visibilitychange', visibilityChanged);
        };
      }, []);

      function showMaxAtArrival() {
        const element = rail.current;
        const maxPosition = maxIndex / denominator;
        if (!pendingMax.current || !element || position !== maxPosition) return;
        const progress = Number.parseFloat(window.getComputedStyle(element).getPropertyValue(progressProperty));
        if (!Number.isFinite(progress) || Math.abs(progress - maxPosition) > 0.000001 ||
            element.getAnimations().some(animation => animation.transitionProperty === progressProperty &&
              (animation.pending || animation.playState === 'running'))) return;
        pendingMax.current = false;
        setMaxCue(++cueSequence.current);
      }

      // Departing and returning within Max can have the same React position
      // because intermediate sub-step changes are painted directly.
      useLayoutEffect(showMaxAtArrival, [position, effort, dragging, draft]);

      useEffect(() => {
        if (index !== maxIndex) setMaxCue(null);
      }, [index, maxIndex]);
      useEffect(() => {
        if (maxCue === null) return;
        const timeout = setTimeout(() => setMaxCue(null), 3000);
        return () => clearTimeout(timeout);
      }, [maxCue]);

      async function commit(nextIndex, fromNode = false, cueAtMax = fromNode) {
        if (blocked || saving.current || !Number.isInteger(nextIndex) || nextIndex < 0 || nextIndex > last) return;
        const current = directory.getSnapshot();
        const latest = getModel(current, mode);
        if (current.pending || !latest || latest.provider !== model.provider || latest.model !== model.model ||
            latest.effort !== model.effort || latest.nativeEffort !== model.nativeEffort ||
            latest.ids.length !== model.ids.length || latest.ids.some((id, i) => id !== model.ids[i])) return;
        const next = model.ids[nextIndex];
        pendingMax.current = nextIndex === maxIndex && cueAtMax && (!fromNode || latest.effort !== next);
        if (latest.effort === next) return;
        setNodeTravel(fromNode);
        saving.current = true;
        setSubmission({ effort: next, modeChange: next === persistent || mode === true });
        try {
          reportFailure(null);
          const native = next === persistent ? latest.maximum : next;
          const result = await select({
            provider: latest.provider, model: latest.model,
            ...(native === undefined ? {} : { reasoningEffort: native }),
          }, next === persistent, mode);
          if (!result?.ok) throw new Error('Unable to select effort');
        } catch {
          pendingMax.current = false;
          setMaxCue(null);
          reportFailure(next === persistent || mode ? '持续模式切换未确认，请核对当前档位并重试。' : '未能保存推理等级，请重试。');
        } finally {
          saving.current = false;
          setSubmission(null);
        }
      }

      function pointAt(event, active) {
        const rect = active?.rect ?? event.currentTarget.getBoundingClientRect();
        if (active) active.rect = rect;
        if (![event.clientX, event.clientY, rect.left, rect.top, rect.width, rect.height].every(Number.isFinite) ||
            rect.width <= 22 || rect.height <= 0) return null;
        const span = Math.max(1, rect.width - 22);
        const offset = event.clientX - rect.left - 11;
        const gap = hasPersistent ? Math.min(dockGap, span / denominator) : 0;
        const nativeSpan = span - gap;
        const step = nativeSpan / Math.max(1, maxIndex);
        const dy = event.clientY - rect.top - rect.height / 2;
        const value = gap && offset > nativeSpan
          ? maxIndex + Math.min(1, (offset - nativeSpan) / gap)
          : Math.max(0, Math.min(1, offset / nativeSpan)) * maxIndex;
        const position = value / denominator;
        const nearest = Math.round(value);
        const distance = Math.hypot(offset - (nearest > maxIndex ? span : nearest * step), dy);
        const node = last > 0 && distance <= thumbSize / 2
          ? nearest
          : null;
        // Resist the final drag until the hold completes. The moving disc
        // stays joined to the dock without painting an enabled infinity.
        const reach = Math.min(thumbSize * .42, gap * .32);
        const inDock = hasPersistent && offset >= span - reach && Math.abs(dy) <= rect.height * 1.5;
        const dragPosition = hasPersistent && !mode && offset > nativeSpan
          ? (maxIndex + .47 * Math.min(1, (offset - nativeSpan) / (gap - reach))) / denominator
          : position;
        return { position, dragPosition, nearest, node, inDock, rect };
      }

      function start(event) {
        if (!isTrusted(event) || !event.isPrimary || !Number.isInteger(event.pointerId) || blocked || saving.current ||
            last < 1 || event.button !== 0 || gesture.current) return;
        const point = pointAt(event);
        if (!point) return;
        event.preventDefault();
        try { event.currentTarget.setPointerCapture(event.pointerId); } catch { return; }
        gesture.current = {
          id: event.pointerId, type: event.pointerType, target: event.currentTarget, signature, startX: event.clientX,
          position, node: point.node, rect: point.rect, dragging: false,
        };
        pendingMax.current = false;
        setHoveredNode(null);
      }

      function focusFromPointer() {
        setPointerFocus(true);
        input.current?.focus({ preventScroll: true });
      }

      function move(event) {
        if (!isTrusted(event) || !event.isPrimary) return;
        const active = gesture.current;
        if (!active) {
          setHoveredNode(blocked || event.pointerType === 'touch' ? null : pointAt(event)?.node ?? null);
          return;
        }
        if (active.id !== event.pointerId || active.type !== event.pointerType || active.signature !== signature || blocked) return;
        const point = pointAt(event, active);
        if (!point) { cancelGesture(); return; }
        if (!active.dragging) {
          if (Math.abs(event.clientX - active.startX) < 3) return;
          active.dragging = true;
          setNodeTravel(false);
          focusFromPointer();
        }
        const charging = !mode && point.inDock;
        if (charging && active.hold) return;
        const nextPosition = point.dragPosition;
        if (active.position === nextPosition && !active.hold && !charging) return;
        // Native pointer events already track the display clock. Within one
        // level the only change is the shared fill/thumb position. Update it
        // before paint without queuing a React render or a second frame.
        const continuous = dragging && !active.hold && !charging && !hold && !ready &&
          Math.round(nextPosition * last) === index && nextPosition !== maxIndex / denominator;
        active.hold = charging ? {} : null;
        active.ready = false;
        if (active.position !== nextPosition) {
          pendingMax.current = nextPosition === maxIndex / denominator;
        }
        active.position = nextPosition;
        if (dragging && !ready && rail.current) {
          paintedDrag.current = true;
          rail.current.style.setProperty(progressProperty, nextPosition);
          if (continuous) return;
        }
        setDraft({ signature, position: nextPosition, hold: active.hold });
      }

      function finish(event, accept) {
        if (!isTrusted(event)) return;
        const active = gesture.current;
        if (!active || active.id !== event.pointerId || active.type !== event.pointerType) return;
        const point = accept && event.isPrimary && !blocked && active.signature === signature ? pointAt(event) : null;
        if (!point) {
          cancelGesture();
          return;
        }
        gesture.current = null;
        setDraft(null);
        const { nearest, node } = point;
        if (!active.dragging) {
          if (node !== null && node === active.node) {
            focusFromPointer();
            void commit(node, true);
          }
          return;
        }
        if (hasPersistent && !mode && nearest === last && (!active.ready || !point.inDock)) {
          pendingMax.current = false;
          setMaxCue(null);
          return;
        }
        const cueAtMax = active.position !== maxIndex / denominator || pendingMax.current;
        pendingMax.current = false;
        void commit(nearest, false, cueAtMax);
      }

      function settled(event) {
        if (!isTrusted(event) || event.target !== event.currentTarget || event.propertyName !== progressProperty) return;
        setNodeTravel(false);
        showMaxAtArrival();
      }

      return h('div', null,
        h('div', { ref: heading, className: 'dsh-hk-head', 'data-effort': hold ? 'persistent' : effortAttr,
          'data-holding': hold ? '' : undefined, 'data-ready': ready ? '' : undefined },
          team,
          h('div', { className: 'dsh-hk-meta' },
            h('strong', { className: 'dsh-hk-value', 'aria-hidden': true }, hold ? '持续' : name),
            h('button', {
              type: 'button', className: 'dsh-hk-model-name', 'data-dsh-hk-model': '',
              title: modelName, 'aria-label': `切换模型，当前 ${modelName}`, onClick: showModels,
            }, hold ? holdHint : noticeShowing ? h('span', { key: maxCue, className: 'dsh-hk-max-notice', 'aria-hidden': true }, maxNotice) : `${modelName} ›`),
            h('span', { className: 'dsh-hk-announcement', role: 'status' }, hold ? holdHint : noticeShowing ? maxNotice : ''),
          ),
          h(NativeStyleButton, { onClick: showNative }),
        ),
        h('div', {
          ref: rail, className: 'dsh-hk-rail', 'data-effort': effortAttr,
          'data-holding': hold ? '' : undefined, 'data-ready': ready ? '' : undefined,
          'data-with-dock': hasPersistent ? '' : undefined,
          'data-near-dock': hasPersistent && index >= maxIndex ? '' : undefined,
          'data-thumb-hover': !blocked && hoveredNode === index ? '' : undefined,
          title: hasPersistent && (hoveredNode === last || effort === persistent) ? modeHint : undefined,
          'data-drag': dragging ? '' : undefined,
          'data-pointer-focus': pointerFocus ? '' : undefined,
          'data-tap': nodeTravel ? '' : undefined,
          'data-node-hover': !blocked && hoveredNode !== null ? '' : undefined,
          style: {
            [progressProperty]: position,
            '--hk-steps': denominator,
            '--hk-max-stop': maxIndex,
          },
          onPointerDown: start, onPointerMove: move,
          onPointerLeave: () => setHoveredNode(null),
          onPointerUp: event => finish(event, true),
          onPointerCancel: event => finish(event, false),
          onLostPointerCapture: event => finish(event, false),
          onTransitionEnd: settled, onTransitionCancel: settled,
        },
          h('span', { className: 'dsh-hk-lane', 'aria-hidden': true },
            ...model.ids.map((id, stop) => id === persistent ? null : h('i', {
              key: id ?? 'provider-default', className: 'dsh-hk-tick', 'aria-hidden': true,
              'data-hovered': !blocked && stop === hoveredNode ? '' : undefined,
              style: { '--hk-stop': stop / Math.max(1, maxIndex) },
            })),
            h('span', { className: 'dsh-hk-fill' },
              h('span', { 'data-layer': 'max' }),
              h('span', { 'data-layer': 'flow' }, currentStars),
              hasPersistent && h('span', { 'data-layer': 'persistent' }),
              hasPersistent && h('span', { 'data-layer': 'orbit' }, orbitStars),
            ),
          ),
          noticeShowing && h('span', { key: maxCue, className: 'dsh-hk-burst', 'aria-hidden': true }, ...burstSparks),
          h('span', { className: 'dsh-hk-thumb', 'aria-hidden': true },
            hasPersistent && liquid, hasPersistent && infinityMark),
          h('input', {
            type: 'range', className: 'dsh-hk-range', ref: input,
            // Native disabled drops keyboard focus. Keep it during our own write,
            // rejecting further input until both the directory and command settle.
            min: 0, max: last, step: 1, value: index, disabled: (blocked && !submitting) || last < 1,
            'aria-busy': submitting || undefined, 'aria-disabled': submitting || undefined,
            'aria-label': '推理等级', 'aria-valuetext': name,
            'aria-description': hasPersistent ? modeHint : undefined,
            onBlur: () => setPointerFocus(false),
            onKeyDown: event => {
              if (rangeKeys.has(event.key)) {
                setPointerFocus(false);
                event.stopPropagation();
                if (saving.current || blocked) event.preventDefault();
              }
            },
            onChange: event => {
              if (isTrusted(event) && !gesture.current) {
                void commit(event.currentTarget.valueAsNumber);
              }
            },
          }),
        ),
      );
    }

    // DSH 0.3 scopes popups to the originating plugin. Older mounts use the body directly.
    function BodyPortal({ children }) {
      return createPortal(children, document.body);
    }

    function Seat(props) {
      const { directory, available, load, loadProviderKinds, useSession, useSessions, useProjection, sessionId } = props;
      const { useDocumentPortal = () => BodyPortal } = props;
      const Portal = useDocumentPortal();
      const state = useSyncExternalStore(directory.subscribe, directory.getSnapshot);
      const addressedChild = useSession(snapshot => snapshot.subagent !== null);
      const listedChild = useSessions(snapshot => snapshot.byId[sessionId]?.origin === 'subagent');
      const allowed = available && !addressedChild && !listedChild;
      const mode = useSyncExternalStore(props.persistence.subscribe, props.persistence.getSnapshot);
      const queryResult = props.useChat?.(lastQuery);
      const teamEnabled = useProjection('agentTeam', value => value?.enabled);
      const needsDisableConfirmation = useProjection('modelSelection', value => value == null ? undefined : value.lastUsed !== null);
      const model = useMemo(() => getModel(state, mode), [state, mode]);
      const saved = state.current;
      const active = state.groups.find(group => group.id === saved?.provider)
        ?.models.find(option => option.id === saved?.model);
      const modelName = active?.name ?? '选择模型';
      const trigger = useRef(null);
      const popup = useRef(null);
      const choosing = useRef(false);
      const writableSession = useRef(null);
      const activePane = useRef(null);
      const dialogId = useId();
      const anchorName = anchorNameFor(dialogId);
      const [pane, setPane] = useState(null);
      const [error, setError] = useState(null);
      const [saving, setSaving] = useState(false);
      const [providerKinds, setProviderKinds] = useState(() => new Map());
      const locked = props.locked || state.pending != null || saving;
      const open = pane !== null;
      const view = pane?.view;
      const isCurrentPane = () => pane !== null && activePane.current === pane;
      const canWrite = () => isCurrentPane() && writableSession.current === sessionId;
      const reportFailure = message => { if (isCurrentPane()) setError(message); };

      function select(selection, enable, previous) {
        if (!canWrite()) return Promise.resolve(undefined);
        if (enable || previous) {
          return props.persistence.change(selection, enable, previous, canWrite);
        }
        return props.select(selection);
      }

      function close(returnFocus = true) {
        if (!isCurrentPane()) return;
        activePane.current = null;
        setPane(null);
        setError(null);
        if (returnFocus) trigger.current?.focus({ preventScroll: true });
      }
      function changeView(next) {
        const shown = { view: next };
        activePane.current = shown;
        setError(null);
        setPane(shown);
        return shown;
      }
      function launch(event) {
        if (!isTrusted(event) || !allowed) return;
        if (open) {
          close();
          return;
        }
        if (props.locked) return;
        void props.persistence.refresh();
        const shown = changeView(active ? 'effort' : 'models');
        void load().catch(() => {
          if (activePane.current === shown) setError('未能加载模型目录，请重试。');
        });
      }

      function handleDialogKeys(event) {
        if (!isTrusted(event) || !isCurrentPane()) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          if (view === 'models' && active) changeView('effort');
          else close();
          return;
        }
        if (view !== 'models' || event.altKey || event.ctrlKey || event.metaKey ||
            !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
        const choices = Array.from(popup.current?.querySelectorAll('[data-dsh-hk-pick]:not([disabled])') ?? []);
        if (choices.length === 0) return;
        const current = choices.indexOf(document.activeElement);
        let next = 0;
        if (event.key === 'End' || (event.key === 'ArrowUp' && current === -1)) next = choices.length - 1;
        else if (event.key === 'ArrowDown') next = (current + 1) % choices.length;
        else if (event.key === 'ArrowUp') next = (current - 1 + choices.length) % choices.length;
        event.preventDefault();
        event.stopPropagation();
        choices[next].focus();
      }

      useLayoutEffect(() => {
        if (open) popup.current?.focus({ preventScroll: true });
      }, [pane]);
      useLayoutEffect(() => {
        writableSession.current = allowed && !props.locked ? sessionId : null;
        return () => { writableSession.current = null; };
      }, [allowed, props.locked, sessionId]);
      useLayoutEffect(() => () => { activePane.current = null; }, []);
      useEffect(() => {
        if (!open) return;
        const outside = event => {
          if (event.isTrusted && !trigger.current?.contains(event.target) && !popup.current?.contains(event.target)) close(false);
        };
        document.addEventListener('pointerdown', outside, true);
        return () => document.removeEventListener('pointerdown', outside, true);
      }, [pane]);
      useEffect(() => {
        setProviderKinds(kinds => kinds.size ? new Map() : kinds);
        if (!allowed || view !== 'models') return;
        const providerIds = new Set(state.groups.filter(group => !nativeProviders.has(group.id) && group.models.length > 0)
          .map(group => group.id));
        if (providerIds.size === 0) return;
        let active = true;
        void loadProviderKinds(providerIds).then(kinds => {
          if (active && isCurrentPane()) setProviderKinds(kinds);
        }).catch(() => { /* Leave providers under their catalog names. */ });
        return () => { active = false; };
      }, [allowed, pane, state.groups, loadProviderKinds]);

      async function choose(providerId, modelId) {
        if (!canWrite() || locked || choosing.current) return;
        const current = directory.getSnapshot();
        const picked = current.groups.find(group => group.id === providerId)?.models.find(option => option.id === modelId);
        if (!picked || current.pending) return;
        if (current.current?.provider === providerId && current.current.model === modelId) {
          changeView('effort');
          return;
        }
        const choice = { provider: providerId, model: modelId };
        if (typeof picked.reasoning?.defaultEffort === 'string') choice.reasoningEffort = picked.reasoning.defaultEffort;
        choosing.current = true;
        setSaving(true);
        reportFailure(null);
        try {
          const result = await select(choice);
          if (result?.ok) {
            if (isCurrentPane()) changeView('effort');
          } else {
            reportFailure('未能切换模型，请重试。');
          }
        } catch {
          reportFailure('未能切换模型，请重试。');
        } finally {
          choosing.current = false;
          setSaving(false);
        }
      }

      if (!allowed) return null;
      const team = typeof teamEnabled === 'boolean'
        ? h(TeamSwitch, {
          enabled: teamEnabled, disabled: locked || needsDisableConfirmation === undefined,
          // 0.4 publishes the session toggle before its default-setting write
          // finishes. Share the existing host write lock until both settle.
          needsDisableConfirmation, setPending: setSaving,
          teamActions: () => canWrite() ? props.teamActions() : undefined,
          reportFailure, close,
        }) : null;
      const showModels = event => { if (isTrusted(event) && isCurrentPane()) changeView('models'); };
      const showNative = async () => {
        if (!isCurrentPane()) return;
        if (mode) {
          if (!canWrite() || locked) return;
          try {
            const result = await props.persistence.change(null, false, mode, canWrite);
            if (!result?.ok) throw new Error();
          } catch {
            reportFailure('未能确认已关闭持续模式，请重试。');
            return;
          }
        }
        if (isCurrentPane()) props.showNative();
      };
      const groups = view === 'models' ? state.groups.filter(group => group.models.length > 0)
        .toSorted((left, right) => (nativeProviders.get(left.id)?.order ?? 2) - (nativeProviders.get(right.id)?.order ?? 2)) : [];
      function renderProvider(group) {
        const label = nativeProviders.get(group.id)?.label ?? group.name;
        return h('div', { key: group.id, role: 'group', 'aria-label': label },
          h('div', { className: 'dsh-hk-model-group' }, label),
          ...group.models.map(option => {
            const checked = group.id === saved?.provider && option.id === saved?.model;
            return h('button', {
              key: option.id, type: 'button', 'data-dsh-hk-pick': '',
              disabled: locked, 'aria-pressed': checked, title: option.name,
              onClick: event => { if (isTrusted(event)) void choose(group.id, option.id); },
            }, h('span', null, option.name), checked && h(Mark, { checked: true }));
          }),
        );
      }
      const catalogGroups = groups.filter(group => !nativeProviders.has(group.id));
      function renderSource(kind, title) {
        const matches = catalogGroups.filter(group => providerKinds.get(group.id) === kind);
        return matches.length > 0 && h('section', { 'aria-label': title },
          h('h3', { className: 'dsh-hk-model-source-title' }, title),
          ...matches.map(renderProvider),
        );
      }
      const panel = view === 'models'
        ? h('div', { className: 'dsh-hk-model-list' },
          h('h2', { className: 'dsh-hk-model-heading' },
            h('button', {
              type: 'button', className: 'dsh-hk-back', 'aria-label': '返回',
              onClick: event => {
                if (!isTrusted(event) || !isCurrentPane()) return;
                if (active) changeView('effort');
                else close();
              },
            }, h(Mark)),
            '选择模型',
          ),
          groups.length === 0 && h('p', { className: 'dsh-hk-empty' }, state.loading ? '正在加载模型…' : '暂无可用模型'),
          ...groups.filter(group => nativeProviders.has(group.id)).map(renderProvider),
          renderSource('thirdParty', '第三方模型提供商'),
          renderSource('custom', '自定义模型 API'),
          ...catalogGroups.filter(group => !providerKinds.get(group.id)).map(renderProvider),
        )
        : model
          ? h(PanelBody, {
            key: JSON.stringify([model.provider, model.model]),
            model, state, mode, directory, team, select, locked, reportFailure, modelName, showModels, showNative,
          })
          : h('div', { className: 'dsh-hk-head' },
            team,
            h('div', { className: 'dsh-hk-meta' },
              h('button', {
                type: 'button', className: 'dsh-hk-model-name', 'data-dsh-hk-model': '', onClick: showModels,
              }, modelName, ' ›'),
              h('p', { className: 'dsh-hk-empty' }, '此模型没有可调的推理档位。'),
            ),
            h(NativeStyleButton, { onClick: showNative }),
          );

      function triggerContents(effortLabel, showTeam = false) {
        const continuous = mode && effortLabel === '持续';
        return [
          showTeam ? h(TeamIcon, { key: 'team', filled: true })
            : !continuous && h('span', { key: 'compact', className: 'dsh-hk-compact', 'aria-hidden': true }, '◈'),
          h('span', { key: 'model', className: 'dsh-hk-trigger-name' }, modelName),
          (model || continuous) && h('span', { key: 'effort', className: 'dsh-hk-trigger-effort' }, effortLabel),
          !continuous && h(Mark, { key: 'chevron' }),
        ];
      }

      const triggerLabel = mode ? '持续' : model?.entries.get(model.effort);
      return h('div', { className: 'dsh-hk dsh-hk-seat' },
        h('button', {
          ref: trigger, type: 'button', className: 'dsh-hk-trigger', 'data-dsh-hk-trigger': '',
          'data-persistent': mode ? '' : undefined, title: queryResult || (mode ? modeHint : undefined),
          'aria-haspopup': 'dialog', 'aria-expanded': open, 'aria-controls': open ? dialogId : undefined,
          'aria-label': triggerLabel ? `${modelName} ${triggerLabel}` : modelName,
          'aria-description': teamEnabled === true ? '智能体团队已开启' : undefined,
          disabled: props.locked && !open,
          onClick: launch,
          onKeyDown: event => { if (isTrusted(event) && event.key === 'Escape' && open) { event.stopPropagation(); close(); } },
        }, ...triggerContents(triggerLabel, teamEnabled === true)),
        // Match the button's Off geometry without changing its visible caption or its hit target.
        h('span', {
          className: 'dsh-hk-trigger dsh-hk-off-anchor', 'aria-hidden': true, style: { anchorName },
        }, ...triggerContents('Off')),
        open && h(Portal, null, h('section', {
          id: dialogId, ref: popup, className: 'dsh-hk dsh-hk-popup', 'data-dsh-hk-popup': '', 'data-view': view,
          'data-continuous': model?.entries.has(persistent) && view === 'effort' ? '' : undefined,
          role: 'dialog', tabIndex: -1, 'aria-label': view === 'models' ? '切换模型' : '推理滑块',
          style: { '--hk-anchor': anchorName },
          onBlur: event => {
            if (isTrusted(event) && event.relatedTarget && !trigger.current?.contains(event.relatedTarget) &&
                !popup.current?.contains(event.relatedTarget)) close(false);
          },
          onKeyDown: handleDialogKeys,
        },
          panel,
          error && h('p', { role: 'alert' }, error),
        )),
      );
    }

    function NativeOption({ restore, dismiss }) {
      return h('div', { className: 'dsh-hk' },
        h('button', {
          type: 'button', role: 'menuitem', className: 'dsh-hk-restore',
          onClick: event => {
            if (!isTrusted(event)) return;
            dismiss();
            restore();
          },
        }, '启用推理滑块'),
      );
    }

    return {
      inject: ['slots', 'modelDirectories', 'sessions'],
      apply(ctx) {
        let active = true;
        let stopSeat;
        let stopRestore;
        let readProviderDirectory;
        let commands;
        const watchers = new Set();
        const refreshModes = () => { for (const refresh of watchers) void refresh(); };
        // Claim just our own clock/review notices in the Chat projection. Do
        // not filter their text, change the request, or touch other views.
        ctx.inject(['uiConversation'], scope => {
          scope.uiConversation.events?.register?.({
            kind: 'dsh-huakuai-context', target: 'chat',
            match: event => event.type === 'user/message' && event.data?.source?.kind === 'dsh-huakuai'
              ? { id: String(event.seq), role: 'start', exclusive: true } : null,
            start: () => null, update: () => null, buildViewNode: () => null,
          });
        });
        ctx.inject(['remote', 'remote.commands'], scope => {
          scope.effect(() => {
            commands = scope.remote.commands;
            refreshModes();
            window.addEventListener('focus', refreshModes);
            return () => {
              window.removeEventListener('focus', refreshModes);
              commands = undefined;
              refreshModes();
            };
          }, 'dsh-huakuai: persistent mode commands');
          scope.remote.$on?.('commands/change', refreshModes);
        });
        // Ask for the read-only command descriptor on entry and invalidation,
        // never execute /status or poll the host from the display clock.
        function watchWork(sessionId, notify) {
          let revision = 0;
          async function refresh() {
            const request = ++revision;
            const service = commands;
            if (!active || !service || ctx.sessions.subagentAddress(sessionId) !== undefined) {
              notify(false);
              return;
            }
            try {
              const response = await service.list(sessionId);
              if (!active || service !== commands || request !== revision) return;
              const phase = response?.ok && Array.isArray(response.value) ? commandPhase(response.value) : null;
              notify(phase === 'resting' ? 'resting' : phase === 'on');
            } catch {
              if (active && request === revision) notify(false);
            }
          }
          watchers.add(refresh);
          void refresh();
          return () => {
            revision++;
            watchers.delete(refresh);
          };
        }
        ctx.slots.inject('conversation.chat.commandview', () => ctx.slots.register({
          name: 'conversation.chat.commandview', key: 'persistent',
        }, PersistentReceipt));
        // The built-in Chat module declares commandview after its prompt row.
        ctx.slots.inject('conversation.chat.commandview', () => mountPromptView(ctx.slots));
        ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({
          name: 'tool.call.toolview', key: 'persistent_check',
        }, PersistentCheck));
        ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
          name: 'conversation.input.dock', id: 'dsh-huakuai.work', order: 30,
          inject: () => ({ watchWork }),
        }, WorkDock));
        const writingSessions = new Set();
        ctx.inject(['remote', 'remote.llm'], scope => {
          scope.effect(() => {
            readProviderDirectory = () => scope.remote.llm.listConfigurableProviders();
            return () => { readProviderDirectory = undefined; };
          }, 'dsh-huakuai: provider directory');
        });
        async function loadProviderKinds(providerIds) {
          // Keep only classifications for providers present in this session's catalog.
          const result = await readProviderDirectory?.();
          if (!result?.ok || !Array.isArray(result.value)) return new Map();
          const kinds = new Map();
          for (const entry of result.value) {
            const provider = entry?.provider;
            if (typeof provider !== 'string' || !providerIds.has(provider) || typeof entry.declared !== 'boolean') continue;
            const kind = entry.declared ? 'custom' : 'thirdParty';
            // Conflicting declarations use the normal unclassified display.
            kinds.set(provider, kinds.has(provider) && kinds.get(provider) !== kind ? null : kind);
          }
          return kinds;
        }
        function registerSeat() {
          let registered = true;
          const unregister = ctx.slots.register({
            name: slot,
            id: 'dsh-huakuai',
            priority: -10,
            inject(sessionId) {
              const directory = ctx.modelDirectories.directoryFor(sessionId);
              const getSnapshot = modelSnapshot(directory.store);
              const available = ctx.sessions.subagentAddress(sessionId) === undefined;
              const canUse = () => active && registered && available && ctx.sessions.subagentAddress(sessionId) === undefined;
              const canWrite = () => canUse() && !writingSessions.has(sessionId) && directory.store.getSnapshot().pending == null;
              async function write(operation) {
                if (!canWrite()) return undefined;
                writingSessions.add(sessionId);
                try {
                  return await operation();
                } finally {
                  writingSessions.delete(sessionId);
                }
              }
              const listeners = new Set();
              let mode = null;
              let revision = 0;
              // DSH can acknowledge select() before delivering the session projection.
              // Wait for the requested native effort on both sides of a mode change.
              function waitForEffort(before, target, valid) {
                return new Promise(resolve => {
                  let done = false;
                  let unsubscribe;
                  const timer = setTimeout(() => finish(false), 2500);
                  function finish(ok) {
                    if (done) return;
                    done = true;
                    clearTimeout(timer);
                    unsubscribe?.();
                    resolve(ok);
                  }
                  function inspect() {
                    try {
                      const current = getModel(getSnapshot(), mode);
                      if (!valid() || current?.provider !== before.provider || current.model !== before.model ||
                          current.maximum !== before.maximum || !current.entries.has(persistent) ||
                          !current.entries.has(target)) return finish(false);
                      if (current.nativeEffort === target) return finish(true);
                      if (current.nativeEffort !== before.nativeEffort) finish(false);
                    } catch { finish(false); }
                  }
                  inspect();
                  if (!done) {
                    try {
                      unsubscribe = directory.store.subscribe(inspect);
                      if (done) unsubscribe?.();
                      else inspect();
                    } catch { finish(false); }
                  }
                });
              }
              async function refresh() {
                const serial = ++revision;
                let actual = null;
                try {
                  const response = canUse() && await commands?.list(sessionId);
                  if (response?.ok && Array.isArray(response.value)) {
                    const phase = commandPhase(response.value);
                    if (phase) actual = phase !== 'off';
                  }
                } catch { /* A failed read cannot confirm the last known mode. */ }
                if (serial !== revision || !canUse()) return null;
                if (actual !== mode) {
                  mode = actual;
                  for (const listener of listeners) listener();
                }
                return mode;
              }
              const persistence = {
                refresh,
                getSnapshot: () => mode,
                subscribe(listener) {
                  listeners.add(listener);
                  watchers.add(refresh);
                  void refresh();
                  return () => {
                    listeners.delete(listener);
                    if (!listeners.size) {
                      watchers.delete(refresh);
                      revision++;
                    }
                  };
                },
                change(selection, enabled, previous, stillCurrent) {
                  return write(async () => {
                    const valid = () => canUse() && stillCurrent() && !getSnapshot().pending;
                    const before = getModel(getSnapshot(), mode);
                    if (!commands || previous !== mode || !valid()) return undefined;
                    if (selection && (!before || before.model !== selection.model || before.provider !== selection.provider ||
                        !before.entries.has(selection.reasoningEffort) || (enabled &&
                          (selection.reasoningEffort !== before.maximum || !before.entries.has(persistent))))) return undefined;
                    let command = enabled ? '/persistent on' : selection ? '/persistent off --select' : '/persistent off';
                    if (enabled && before.nativeEffort !== before.maximum) {
                      // Capture the explicit native effort before selecting Max. An empty
                      // value preserves an implicit default. Never include route labels,
                      // catalog diagnostics, model names or a copy of the selection.
                      const old = getSnapshot().current?.reasoningEffort;
                      if (old !== undefined && (old.length > 100 || !old.trim() ||
                          /[\p{Cc}\p{Cf}\p{Cs}\u2028\u2029]/u.test(old))) return undefined;
                      if (old === undefined || caption.has(old)) {
                        command += ' --restore=' + (old ?? '');
                      } else {
                        command += ' --restore-ref=' + await restoreReference(old);
                        // Web Crypto is asynchronous. Re-check the exact original choice
                        // and the offered maximum before making any native change.
                        const state = getSnapshot();
                        const current = getModel(state, mode);
                        if (!valid() || previous !== mode || current?.provider !== before.provider ||
                            current.model !== before.model || current.maximum !== before.maximum ||
                            state.current?.reasoningEffort !== old || !current.entries.has(persistent)) return undefined;
                      }
                      const result = await directory.select(selection);
                      if (!result?.ok) return result;
                      if (!await waitForEffort(before, before.maximum, valid)) return undefined;
                      const latest = getModel(getSnapshot(), mode);
                      if (!valid() || latest?.provider !== before.provider || latest.model !== before.model ||
                          latest.nativeEffort !== before.maximum || latest.maximum !== before.maximum) return undefined;
                    }
                    if (!valid() || previous !== mode) return undefined;
                    try {
                      const result = await commands.execute(sessionId, command, []);
                      if (!result?.ok || result.value?.result?.kind !== 'success') return undefined;
                    } finally {
                      await refresh();
                    }
                    if (mode !== enabled) return undefined;
                    if (!enabled && selection && before.nativeEffort !== selection.reasoningEffort) {
                      const current = getModel(getSnapshot());
                      if (!valid() || current?.provider !== before.provider || current.model !== before.model ||
                          current.nativeEffort !== before.nativeEffort || !current.entries.has(selection.reasoningEffort)) return undefined;
                      const result = await directory.select(selection);
                      if (!result?.ok) return result;
                      if (!await waitForEffort(before, selection.reasoningEffort, valid) || mode !== enabled) return undefined;
                    }
                    return { ok: true };
                  });
                },
              };
              return {
                available, persistence,
                directory: {
                  subscribe: callback => directory.store.subscribe(callback),
                  getSnapshot,
                },
                async load() { if (canUse()) await directory.load(); },
                loadProviderKinds: providerIds => canUse() ? loadProviderKinds(providerIds) : Promise.resolve(new Map()),
                select: ({ provider, model, reasoningEffort }) => write(() => {
                  const target = getSnapshot().groups.find(group => group.id === provider)?.models.find(option => option.id === model);
                  if (!target || (reasoningEffort !== undefined && !target.reasoning?.efforts.some(level => level.id === reasoningEffort) &&
                      target.reasoning?.defaultEffort !== reasoningEffort)) return undefined;
                  const route = { provider, model };
                  if (reasoningEffort !== undefined) route.reasoningEffort = reasoningEffort;
                  return directory.select(route);
                }),
                teamActions() {
                  if (!canWrite()) return undefined;
                  // 0.3 moved the actions from the menu row to a keyed detail pane.
                  // Resolve live entries on every click. Never bypass the native confirmation.
                  const nativeTeam = entry => entry?.locale === 'agent-team' &&
                    (entry.options.priority ?? 0) === 0 && (entry.module === undefined || entry.module === teamModule);
                  const row = ctx.slots.entriesOfSlot(optionsSlot).find(entry => entry.options.id === 'agent-team');
                  if (!nativeTeam(row)) return undefined;
                  const pane = ctx.slots.entriesOfSlot(paneSlot).find(entry => entry.options.key === 'agent-team');
                  if (pane && !nativeTeam(pane)) return undefined;
                  const confirmation = ctx.slots.entriesOfSlot('shell.overlay').some(entry =>
                    entry.options.id === 'agent-team.disable' && nativeTeam(entry),
                  );
                  const actions = (pane ?? row).inject?.(sessionId);
                  if (typeof actions?.selectTeamMode !== 'function') return undefined;
                  return {
                    selectTeamMode: enabled => write(() => actions.selectTeamMode(enabled)),
                    requestDisableConfirmation: confirmation && typeof actions.requestDisableConfirmation === 'function'
                      ? () => { if (canWrite()) actions.requestDisableConfirmation(); }
                      : undefined,
                  };
                },
                showNative,
              };
            },
          }, Seat);
          return () => {
            registered = false;
            unregister();
          };
        }
        function restore() {
          if (!active) return;
          stopRestore?.();
          stopRestore = undefined;
          stopSeat ??= ctx.slots.inject(slot, registerSeat);
        }
        function showNative() {
          if (!active) return;
          stopSeat?.();
          stopSeat = undefined;
          stopRestore ??= ctx.slots.inject(optionsSlot, () => ctx.slots.register({
            name: optionsSlot,
            id: 'dsh-huakuai.restore',
            inject: () => ({ restore }),
          }, NativeOption));
        }
        ctx.effect(() => {
          const stylesheet = document.createElement('style');
          stylesheet.textContent = styles;
          document.head.append(stylesheet);
          return () => {
            active = false;
            stylesheet.remove();
          };
        }, 'dsh-huakuai: styles');
        restore();
      },
    };
  },
});
