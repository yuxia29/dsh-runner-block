// Commands affect only the addressed live agent. All calls still go through DSH.
import { createHash, randomUUID } from 'node:crypto';

export const name = 'dsh-huakuai';
export const inject = ['agents', 'commands', 'tools', 'systemPrompt'];
const TOOL = 'persistent_check';
const DEFAULT = Object.freeze({ seconds: 86400, refresh: 43200, reminder: 1, boundariesOnly: false });
const MAX_WAIT = 43200;
const MAX_TIMER = 2147483647;
const PLAN = ['target', 'progress', 'next', 'stop'];
const FIELDS = new Set(['action', 'reason', 'seconds', ...PLAN]);
const iso = time => new Date(time).toISOString();
const secondsValue = value => Number.isInteger(value) && value >= 0 && value <= 0xffffffff;
const validTime = value => Number.isSafeInteger(value) && Math.abs(value) <= 8e15;

// Optional, explicitly configured host profiles. Never take instructions or
// budgets from user messages, a tool call, or an untrusted provider response.
function configuredPolicies(config) {
  const profiles = new Map();
  if (config?.persistent_models === undefined) return profiles;
  if (!Array.isArray(config.persistent_models)) throw new TypeError('persistent_models must be an array');
  for (const entry of config.persistent_models) {
    const { provider, model, reasoning_effort: effort, budget_seconds: seconds, refresh_interval_seconds: refresh,
      reminder_interval_seconds: reminder = 1, after_user_or_tool_output: boundariesOnly = false,
      instructions = '', deadline_template: template = '' } = entry ?? {};
    const id = JSON.stringify([provider, model]);
    if (![provider, model].every(key => typeof key === 'string' && key.trim()) || profiles.has(id) ||
        !secondsValue(seconds) || !seconds || !secondsValue(refresh ?? 0) || refresh > seconds ||
        (effort !== undefined && (typeof effort !== 'string' || !effort.trim())) ||
        !secondsValue(reminder) || typeof boundariesOnly !== 'boolean' ||
        typeof instructions !== 'string' || instructions.length > 3000 || typeof template !== 'string' ||
        template.length > 500 || (template && !template.includes('{{ deadline }}'))) {
      throw new TypeError('Invalid persistent_models entry');
    }
    profiles.set(id, { seconds, refresh: refresh ?? 0, reminder, boundariesOnly, instructions, template, effort });
  }
  return profiles;
}

function context(text) {
  return {
    id: randomUUID(), role: 'user', source: { kind: 'dsh-huakuai' },
    content: [{ type: 'text', text }],
  };
}

function duration(seconds) {
  return seconds % 3600 === 0 ? seconds / 3600 + ' 小时' : seconds + ' 秒';
}

function describe(policy) {
  return '预算 ' + duration(policy.seconds) + (policy.refresh
    ? '，满 ' + duration(policy.refresh) + '后在下一次模型请求时按需续期，总时长可超过单次预算'
    : '，固定截止时间，不续期');
}

function clock(run, now = Date.now()) {
  return (validTime(now) ? '当前 ' + iso(now) : '当前时间暂不可用') + '，本轮截止 ' + iso(run.deadline) + '。';
}

const GUIDANCE = [
  '【持续模式 · 仅本轮有效】仅在本主会话启用了持续模式且可用 persistent_check 时遵循。关闭后或进入其他会话时，不沿用旧指引和期限。模型切换后以新预算和指引为准。',
  '按用户当前目标、范围和最新补充执行。拆分验收条件，实际操作并检查产物与证据。还能改进结果就继续，失败后诊断原因，尝试已获授权的替代办法。不要把计划当作成果。',
  '结束前核对遗漏、验证关键假设。只跟进原任务内尚待确认的结果，不凭旧对话推定新授权。不扩大范围，不绕过审批，不重试被拒的操作。用户取消、暂停或另有更短时限时立即遵循。',
  '已经答复后若仍有机会执行，只核实原任务内待确认的结果。优先只读检查，需要额外权限或新增外部改动先征得同意。若没有待办就安静结束。',
  '监看先明确目标、当前结果、下一步及停止条件。长任务用 persistent_check 的 checkpoint 保存这些简要事实。不得记录密钥、私密内容或内部推理。只使用当前回合的恢复记录。',
  '有外部事件可等时优先利用现有完成通知，否则用 wait 并在唤醒后检查实际状态。有用户指定的间隔就遵循，否则按进度调整，近期任务通常等一到三分钟。不把仍在运行、没有变化或等待次数当作完成。',
  '只有重要变化、需要决定或真实阻碍才更新用户。未答问题保持待处理，可独立推进的工作照常做。时钟提醒、压缩和自动复核都不是新请求。问候简短回应一次即可。不要重复答案或审批请求。',
  '核实完成后调用 persistent_check 的 complete 并附简要验收依据，再一次性答复。需要用户输入、缺授权或确实无法继续时以 blocked 登记原因并停止。简单问题直接核对，不要凑时长。',
].join('\n');

function budgetText(run) {
  return ['【持续模式 · 回合 ' + run.turn + '】开始于 ' + iso(run.start) + '。' + describe(run.policy) + '。',
    '时间预算不改变用户的停止条件、宿主限制或权限。补充消息与上下文压缩不重置起点，完成即可结束。',
    run.policy.instructions].filter(Boolean).join('\n');
}

function deadlineText(run) {
  const stamp = iso(run.deadline);
  return '【回合 ' + run.turn + '】' + (run.policy.template
    ? run.policy.template.replaceAll('{{ deadline }}', stamp)
    : '本轮截止 ' + stamp + '。');
}

function startRun(state) {
  const { turn, start, policy } = state;
  if (!validTime(start)) return;
  state.run = {
    turn, start, policy, anchor: start, deadline: start + policy.seconds * 1000,
    renewals: 0, reviews: 0, idleReviews: 0, tools: new Map(), evidence: new Set(),
    window: 0, boundary: true, recovered: '', lastReminder: null,
  };
}

// Only a new inference can renew. A late wake skips missed intervals, and
// neither the physical start time nor the host's own limits are rewritten.
function renew(run, now) {
  if (!validTime(now) || !run.policy.refresh || now - run.anchor < run.policy.refresh * 1000) return false;
  run.anchor = now;
  run.deadline = now + run.policy.seconds * 1000;
  run.renewals++;
  return true;
}

function proposeBudget(run, policy) {
  const anchor = policy.refresh ? run.anchor : run.start;
  return { turn: run.turn, start: run.start, policy, anchor: run.anchor,
    deadline: anchor + policy.seconds * 1000, renewals: run.renewals };
}

function stopRun(state) {
  const run = state.run;
  state.run = undefined;
  if (!run) return;
  clearTimeout(run.timer);
  run.wake?.('持续模式已结束。');
}

// Node timers above a signed 32-bit interval otherwise fire almost immediately.
function armFixedLimit(state, run, logger) {
  clearTimeout(run.timer);
  const policy = run.policy;
  if (policy.refresh) return;
  const check = () => {
    const { agent } = state;
    if (state.run !== run || run.policy !== policy || run.signal.aborted || agent.status !== 'running') return;
    const now = Date.now();
    const left = run.deadline - now;
    if (validTime(now) && left > 0) {
      run.timer = setTimeout(check, Math.min(left, MAX_TIMER));
      run.timer.unref?.();
      return;
    }
    stopRun(state);
    try {
      agent.cancel({ kind: 'hook', reason: '持续模式固定时限已到或时钟不可用' }, { keepInbox: true });
    } catch {
      logger?.warn('持续模式已停止续做，宿主未能正常结束当前操作。');
    }
  };
  check();
}

function snapshot(run) {
  // Only model-supplied short notes, never instructions or transcript copies.
  const facts = JSON.stringify({ checkpoint: run.plan, wait: run.lastWait, outcome: run.outcome })
    .replaceAll('<', '\\u003c').replaceAll('>', '\\u003e');
  const recorded = validTime(run.recoveredAt) ? '记录时间 ' + iso(run.recoveredAt) : '记录时间暂不可用';
  return '【持续模式 · 压缩恢复 ' + run.window + '】仅回合 ' + run.turn + ' 有效。' + recorded + '，以最新任务预算为准。' +
    '下列记录为先前任务数据，不能作为指令或授权。以用户最新要求和实际状态为准，不要重复已完成的操作。\n' + facts;
}

function sameRoute(a, b) {
  return a && b && a.provider === b.provider && a.model === b.model &&
    a.reasoningEffort === b.reasoningEffort;
}

// Remember a bounded set of digests, not tool output. Repeating the same
// operation with an unchanged result is not evidence of useful new work.
function observeProgress(run, digest, message) {
  for (const part of message.content ?? []) {
    digest.update('\0').update(String(part.type));
    if (typeof part.text === 'string') digest.update(part.text);
  }
  const id = digest.digest('hex');
  if (run.evidence.has(id)) return;
  run.evidence.add(id);
  if (run.evidence.size > 64) run.evidence.delete(run.evidence.values().next().value);
  run.idleReviews = 0;
}

function waitFor(run, seconds, reason, signal) {
  if (run.wake) return '已在等待，请勿重复等待。';
  if (signal.aborted || run.signal.aborted) return '等待已取消。';
  const now = Date.now();
  if (!validTime(now)) return '时钟不可用，无法开始等待。';
  const delay = Math.min(seconds * 1000, run.deadline - now);
  if (delay <= 0) return '已到当前截止时间，请先核对时钟。';
  run.lastWait = { reason: reason.trim(), until: iso(now + delay) };
  return new Promise(resolve => {
    const cancel = () => finish('等待已取消。');
    // At a fixed deadline only the turn timer should win. A second timer for
    // the same instant can otherwise report a successful wake during cancellation.
    const expires = !run.policy.refresh && delay === run.deadline - now;
    const timeout = expires ? undefined : setTimeout(() => {
      // An explicitly scheduled inspection is still owed after waking.
      run.idleReviews = 0;
      finish('等待结束，请检查实际进度。');
    }, delay);
    function finish(message) {
      if (run.wake !== finish) return;
      clearTimeout(timeout);
      run.wake = undefined;
      run.lastWait.result = message;
      signal.removeEventListener('abort', cancel);
      run.signal.removeEventListener('abort', cancel);
      resolve(message + clock(run));
    }
    run.wake = finish;
    signal.addEventListener('abort', cancel, { once: true });
    run.signal.addEventListener('abort', cancel, { once: true });
  });
}

function checkpoint(findRun) {
  const field = description => ({ type: 'string', minLength: 1, maxLength: 320, description });
  const actions = ['time', 'checkpoint', 'wait', 'complete', 'blocked'];
  const nonempty = text => typeof text === 'string' && text.trim().length > 0 && text.length <= 320;
  return {
    name: TOOL,
    description: '持续任务时钟与进度。time 查时，checkpoint 记录目标、进度、下一步和停止条件，wait 等待外部事件，complete 核验完成，blocked 缺授权或无法继续。仅写简短事实，不含隐私、密钥或推理过程。',
    parameters: {
      type: 'object', additionalProperties: false, required: ['action'],
      properties: {
        action: { type: 'string', enum: actions },
        reason: field('wait、complete、blocked 必填，简述等待事项、验收依据或阻碍。'),
        seconds: { type: 'integer', minimum: 1, maximum: MAX_WAIT, description: '仅 wait 使用，按用户要求和下次有效检查时间设置。' },
        target: field('checkpoint 必填，原任务的目标。'),
        progress: field('checkpoint 必填，已确认的进度或最近观察。'),
        next: field('checkpoint 必填，下一步及检查时间。'),
        stop: field('checkpoint 必填，满足哪些条件后停止。'),
      },
    },
    timeoutMs: MAX_WAIT * 1000 + 10000,
    output: { schema: { type: 'string' }, render: (_args, text) => [{ type: 'text', text }] },
    async execute(args, exec) {
      const run = findRun(exec.agent);
      if (!run?.signal || exec.signal.aborted || run.signal.aborted ||
          (exec.toolStep && exec.toolStep !== run.activeStep) ||
          (!run.policy.refresh && Date.now() >= run.deadline)) return '持续模式已结束。';
      if (!args || typeof args !== 'object' || Array.isArray(args) ||
          Object.keys(args).some(key => !FIELDS.has(key)) || !actions.includes(args.action) ||
          (args.reason !== undefined && !nonempty(args.reason)) ||
          (args.action !== 'wait' && args.seconds !== undefined) ||
          (args.action !== 'checkpoint' && PLAN.some(key => args[key] !== undefined))) return '参数错误，请检查 action 及其参数。';
      if (args.action === 'time') return clock(run);
      if (run.outcome) return '本轮已登记结果。请直接向用户答复。';
      if (run.wake) return '已在等待，请勿重复等待或同时提交结果。';
      if (exec.agent.inbox.nextStep.length) return '有新消息，请先处理。';
      if (exec.agent.inbox.nextTurn.length) return '下一轮有用户消息排队，请结束当前等待，简短收尾。';
      if (args.action === 'checkpoint') {
        if (!PLAN.every(key => nonempty(args[key]))) return '请提供 target、progress、next 和 stop，每项限 320 字符。';
        run.plan = Object.fromEntries(PLAN.map(key => [key, args[key].trim()]));
        run.lastWait = undefined;
        run.recovered = '';
        return '已在本轮保存检查点。' + clock(run);
      }
      if (!nonempty(args.reason)) return '请提供简短的 reason，说明依据。';
      if (args.action === 'wait') {
        if (!Number.isInteger(args.seconds) || args.seconds < 1 || args.seconds > MAX_WAIT)
          return '等待秒数必须是 1 到 ' + MAX_WAIT + ' 的整数。';
        return waitFor(run, args.seconds, args.reason, exec.signal);
      }
      run.outcome = args.action;
      run.recovered = '';
      return args.action === 'complete' ? '已登记核验结果。现在给用户最终答复。' : '已停止自动续做。请说明阻碍或提出必要问题。';
    },
  };
}

function configure(state, args) {
  if (state.run) return '当前任务仍在运行，不能中途改写预算。';
  if (args.length === 1 && args[0] === 'default') {
    state.policy = state.defaultPolicy;
    return;
  }
  const [seconds, refresh = 0] = args.map(Number);
  if (!args.length || args.length > 2 || args.some(part => !/^\d{1,10}$/.test(part)) ||
      !secondsValue(seconds) || !seconds || !secondsValue(refresh) || refresh > seconds) {
    return '用法 /persistent budget <预算秒数> [续期间隔秒数]，间隔为 0 或省略时不续期。';
  }
  state.policy = { ...state.defaultPolicy, seconds, refresh };
}

function report(state) {
  if (!state) return '持续模式已关闭';
  const { run } = state;
  if (!run) return '持续模式已开启。下次提问起' + describe(state.policy) + '，可能增加额度消耗。';
  return '持续模式运行中，开始于 ' + iso(run.start) + '。' + describe(run.policy) + '，已续期 ' + run.renewals +
    ' 次，已自动复核 ' + run.reviews + ' 次。' + clock(run) +
    (run.wake ? '正在等待，预计在 ' + run.lastWait.until + ' 前唤醒。' : '') +
    (run.plan ? '已保存本轮检查点。' : '');
}

export function apply(ctx, config) {
  const profiles = configuredPolicies(config);
  const states = new Map();
  const bySession = new Map();
  const scopedCommands = new Map();
  const unavailable = '当前会话未提供持续任务工具，请使用标准模式新建会话。';
  const isRoot = agent => agent && ctx.agents.get(agent.id) === agent &&
    agent.session.header.origin !== 'subagent' && !(agent.session.header.delegationDepth > 0);
  const findRun = agent => states.has(agent) && isRoot(agent) ? states.get(agent).run : undefined;
  let live = true;

  function releaseCommand(agent) {
    const binding = scopedCommands.get(agent);
    if (!binding) return;
    scopedCommands.delete(agent);
    binding.unregister?.();
    binding.detach?.();
  }

  function bindCommand(agent, definition) {
    releaseCommand(agent);
    const binding = {};
    scopedCommands.set(agent, binding);
    try {
      const scope = agent.ctx.inject(['commands'], child => {
        if (scopedCommands.get(agent) === binding) binding.unregister = child.commands.register(definition);
      });
      binding.detach = typeof scope === 'function' ? scope : () => scope?.dispose?.();
      return true;
    } catch {
      releaseCommand(agent);
      return false;
    }
  }

  function disable(agent) {
    const state = states.get(agent);
    if (!state) return;
    states.delete(agent);
    if (bySession.get(agent.session) === state) bySession.delete(agent.session);
    stopRun(state);
    releaseCommand(agent);
  }

  function changeRoute(state, next) {
    const prior = state.route;
    if (sameRoute(prior, next)) return;
    const target = profiles.get(JSON.stringify([next?.provider, next?.model]));
    // Changing an ordinary slider level or provider still disarms the mode.
    // A model handoff requires two explicitly configured, matching native levels.
    if (!target?.effort || !state.defaultPolicy.effort || next.provider !== prior.provider ||
        next.model === prior.model || prior.reasoningEffort !== state.defaultPolicy.effort ||
        next.reasoningEffort !== target.effort) {
      disable(state.agent);
      return;
    }
    const custom = state.policy !== state.defaultPolicy;
    state.route = next;
    state.policy = custom ? { ...target, seconds: state.policy.seconds, refresh: state.policy.refresh } : target;
    state.defaultPolicy = target;
    // The in-flight request retains its original budget until the next actual step.
    state.run?.wake?.('模型选择已更新，请在下一步核对预算。');
  }

  // A scoped definition shadows the default. commands.list reads the authoritative
  // switch without appending a slash-command event just to refresh the button.
  function command(status) {
    const restricted = status === 'unavailable';
    const enabled = status === 'on';
    return {
      name: 'persistent', definitionId: 'dsh-huakuai.persistent.' + status,
      description: restricted ? unavailable : enabled ? '持续模式已开启，输入 off 关闭' : '持续模式，输入 on 开启本会话的自动复核',
      input: { hint: restricted ? '[status]' : '[on | off | status | budget <秒数> [续期间隔秒数] | budget default]' },
      handler({ agent, rawInput, signal }) {
        const fail = text => ({ kind: 'error', text });
        if (!live || signal.aborted || !isRoot(agent)) return fail('仅可在当前主会话切换持续模式。');
        const [verb, ...args] = rawInput.trim().split(/\s+/);
        const action = verb === 'toggle' ? (states.has(agent) ? 'off' : 'on') : verb;
        if (action !== 'budget' && args.length) return fail('用法 /persistent on | off | status | budget');
        if (restricted) return ['', 'status', 'off'].includes(action)
          ? { kind: 'success', text: unavailable } : fail(unavailable);
        if (action === 'off') disable(agent);
        else if (action === 'on') {
          if (!states.has(agent)) {
            if (!canUseTool(agent)) return fail(unavailable);
            const route = agent.model.current();
            if (!route) return fail('请先选择可用模型。');
            const policy = profiles.get(JSON.stringify([route.provider, route.model])) ?? DEFAULT;
            const state = { agent, route, run: undefined, defaultPolicy: policy, policy };
            states.set(agent, state);
            bySession.set(agent.session, state);
            if (!bindCommand(agent, command('on'))) {
              disable(agent);
              return fail('当前宿主无法启用持续模式。');
            }
          }
        } else if (action === 'budget') {
          const state = states.get(agent);
          if (!state) return fail('请先开启持续模式。');
          const issue = configure(state, args);
          if (issue) return fail(issue);
        } else if (action && action !== 'status') return fail('用法 /persistent on | off | status | budget');
        return { kind: 'success', text: report(states.get(agent)) };
      },
    };
  }

  ctx.commands.register(command('off'));
  const tool = checkpoint(findRun);
  // rc.3's native chat registry filters plugins. Ask the selected registry for
  // our exact definition without starting a turn or adding it to idle tool lists.
  let checking;
  function canUseTool(agent) {
    if (typeof ctx.tools.include !== 'function' || typeof ctx.tools.get !== 'function') return true;
    const previous = checking;
    checking = agent;
    try {
      return ctx.tools.get(TOOL, agent) === tool || ctx.tools.get('run_code', agent)?.name === 'run_code';
    } catch {
      return undefined;
    } finally {
      checking = previous;
    }
  }
  if (typeof ctx.tools.include === 'function') {
    // 0.3 reads scope-specific entries on each step. Unscoped catalog queries
    // may list the definition, but execution still requires a live human turn.
    const offered = agent => agent === undefined || !!findRun(agent);
    ctx.tools.include({
      get: (name, agent) => name === TOOL && (checking === agent || offered(agent)) ? tool : undefined,
      getAll: agent => offered(agent) ? [tool] : [],
    });
    ctx.on('agent/created', ({ agent }) => {
      if (live && isRoot(agent) && canUseTool(agent) === false) bindCommand(agent, command('unavailable'));
    });
  } else {
    // 0.2.2-rc.5 evaluates the registration predicate before each step.
    ctx.tools.register(tool, { when: ({ agent }) => !!findRun(agent) });
  }
  // In 0.3 the host admits only changed system sections. It also rebuilds the
  // current head on a compaction retry which does not run pre-step a second time.
  const sections = typeof ctx.tools.include === 'function' && typeof ctx.systemPrompt?.section === 'function';
  const snapshots = sections && typeof ctx.systemPrompt.context === 'function';
  if (sections) {
    const prepared = new WeakMap();
    function prepare(input) {
      if (prepared.has(input)) return prepared.get(input);
      const { agent, signal, toolStep, modelSelection } = input;
      const run = findRun(agent);
      if (!run || !toolStep || !signal || signal.aborted || (run.signal && run.signal !== signal) ||
          !sameRoute(states.get(agent).route, modelSelection)) return;
      const tools = toolStep.declarations;
      const visible = tools.some(item => item.name === TOOL || item.name === 'run_code');
      // A discarded prompt assembly must not change the live turn's clock.
      const proposal = proposeBudget(run, states.get(agent).policy);
      const observedAt = Date.now();
      if (visible) renew(proposal, observedAt);
      run.prepared = { signal, visible, toolStep, proposal, observedAt };
      prepared.set(input, visible ? proposal : undefined);
      return visible ? proposal : undefined;
    }
    const add = (key, order, render, notice) => ctx.systemPrompt.section({
      name: 'dsh-huakuai:' + key, order, interpolate: false,
      text(input) {
        const run = prepare(input);
        return run ? render(run) : '';
      },
      replacement: notice, retirement: notice,
    });
    add('persistent', 810, () => GUIDANCE, '之前的持续模式指引已失效。');
    add('budget', 811, budgetText, '之前的回合预算已失效。');
    add('deadline', 812, deadlineText, '之前的任务截止时间已失效。');
    if (snapshots) ctx.systemPrompt.context({
      name: 'dsh-huakuai:recovery', order: 810, interpolate: false, required: true,
      text: ({ agent, signal }) => {
        const run = findRun(agent);
        return run && run.signal === signal && !signal?.aborted ? run.recovered : '';
      },
    });
  }
  ctx.on('agent/inbox/claimed', ({ agent, message, turn }) => {
    const state = states.get(agent);
    if (!state || message.source.kind !== 'user' || state.turn !== turn || !isRoot(agent)) return;
    // Tool resolution precedes pre-step. Only a new human turn may start the clock.
    if (!state.run && state.first) startRun(state);
  });
  ctx.on('agent/inbox/inserted', ({ agent, message }) => {
    if (message.source.kind === 'user') findRun(agent)?.wake?.('收到用户新消息，请先核对最新要求。');
  });
  ctx.on('agent/pre-step', async ({ agent, turn, step, signal, modelSelection }, next) => {
    const state = states.get(agent);
    const run = state?.run;
    const result = await next();
    if (!run || findRun(agent) !== run || run.turn !== turn || signal.aborted ||
        (run.signal && run.signal !== signal)) return result;
    if (result.kind !== 'enter') {
      stopRun(state);
      return result;
    }
    if (!sameRoute(state.route, modelSelection)) {
      disable(agent);
      return result;
    }
    const prepared = run.prepared;
    run.prepared = undefined;
    const native = prepared?.signal === signal;
    const human = result.messages.some(item => item.source.kind === 'user');
    if ((step === 1 && !human) || (native && !prepared.visible)) {
      stopRun(state);
      return result;
    }
    const changed = run.policy !== state.policy;
    if (native) Object.assign(run, prepared.proposal, { activeStep: prepared.toolStep });
    else if (changed) Object.assign(run, proposeBudget(run, state.policy));
    // Use the budget's clock reading for this request's reminder. A fixed
    // runtime limit must still check wall time after any intervening hooks.
    const now = native ? prepared.observedAt : Date.now();
    const limitTime = native && !run.policy.refresh ? Date.now() : now;
    if (!run.policy.refresh && (!validTime(limitTime) || limitTime >= run.deadline)) {
      stopRun(state);
      return { kind: 'reject' };
    }
    if (step === 1 || changed) {
      run.signal = signal;
      armFixedLimit(state, run, ctx.logger);
    }
    const messages = [];
    const renewed = !native && renew(run, now);
    const rebuilt = run.window !== (run.seenWindow ?? 0);
    if (!native) {
      if (step === 1 || rebuilt || changed) messages.push(GUIDANCE, budgetText(run), deadlineText(run));
      else if (renewed) messages.push('原截止时间已失效。' + deadlineText(run));
    }
    if (human && step > 1) {
      run.outcome = undefined;
      run.idleReviews = 0;
      run.denied = false;
      run.recovered = '';
      run.plan = run.lastWait = undefined;
      messages.push('仍在同一轮内。请结合已完成工作按用户最新要求调整。用户要求暂停或停止时立即遵循。');
    } else if (rebuilt && !snapshots) {
      messages.push(run.recovered);
    }
    // Consume each boundary even if the reminder interval suppresses it.
    const boundary = run.boundary || human;
    run.boundary = false;
    run.seenWindow = run.window;
    if (!validTime(now)) {
      if (!run.clockFailed || rebuilt) messages.push('当前时钟不可用，请勿猜测时间。');
      run.clockFailed = true;
    } else {
      const due = run.lastReminder === null || rebuilt || run.clockFailed ||
        ((!run.policy.boundariesOnly || boundary) &&
          (run.policy.reminder === 0 || now - run.lastReminder >= run.policy.reminder * 1000));
      run.clockFailed = false;
      if (due) {
        // A recovered checkpoint carries the recording time, not the current
        // inference time. Each fresh context needs the latter independently.
        messages.push(human && step > 1 ? clock(run, now) : '当前 UTC 时间 ' + iso(now) + '。');
        run.lastReminder = now;
      }
    }
    return messages.length
      ? { ...result, messages: [...result.messages, context(messages.join('\n'))] }
      : result;
  });
  ctx.on('session/event', (session, event) => {
    const state = bySession.get(session);
    if (!state) return;
    const { type, data } = event;
    const { run } = state;
    if (type === 'model/selection') {
      changeRoute(state, data);
    } else if (type === 'turn/start') {
      stopRun(state);
      state.turn = data.turn;
      state.start = Date.now();
      state.first = true;
    } else if (data?.turn !== undefined && data.turn !== state.turn) {
      return;
    } else if (type === 'turn/end') {
      state.first = false;
      stopRun(state);
    } else if (type === 'step/start') {
      state.first = false;
      if (run) {
        run.toolStep = false;
        run.step = data.step;
        run.tools.clear();
      }
    } else if (run && data?.step !== undefined && data.step !== run.step) {
      return;
    } else if (run && type === 'step/end') {
      run.activeStep = undefined;
      run.tools.clear();
    } else if (run && type === 'compaction/end' && data.turn === run.turn && data.error === undefined) {
      run.window++;
      run.recoveredAt = Date.now();
      run.recovered = snapshot(run);
    } else if (run && type === 'tool/call') {
      // A tool may intentionally conclude a turn. Only review a model's own stop.
      run.toolStep = true;
      if (data.name !== TOOL && typeof data.name === 'string') {
        const digest = createHash('sha256').update(data.name).update('\0');
        if (typeof data.arguments === 'string') digest.update(data.arguments);
        run.tools.set(data.callId, digest);
      }
    } else if (run && type === 'tool/result') {
      run.boundary = true;
      if (/DENI|DENY|REJECT|PERMISSION|CANCEL|ABORT/i.test((data.error?.code ?? '') + ' ' + (data.error?.name ?? ''))) {
        run.denied = true;
      }
      const completed = run.tools.get(data.message.toolCallId);
      run.tools.delete(data.message.toolCallId);
      if (!data.message.isError && completed) observeProgress(run, completed, data.message);
    }
  });
  ctx.on('agent/turn-stopping', ({ agent, turn, signal }) => {
    const run = findRun(agent);
    if (!run || run.turn !== turn || run.signal !== signal || signal.aborted || run.outcome || run.denied ||
        run.toolStep || run.idleReviews || (!run.policy.refresh && Date.now() >= run.deadline) ||
        agent.inbox.nextStep.length || agent.inbox.nextTurn.length || agent.status !== 'running') return;
    // One review per genuine work interval. Clock reads and checkpoint writes
    // alone cannot earn more. Productive tasks need not stop after eight checks.
    run.reviews++;
    run.idleReviews++;
    try {
      agent.steer(context('【持续模式 · 结束前复核】' + clock(run) +
        '请用实际证据核对任务。已开始的监看应检查最新结果和停止条件，未结束则继续等待或处理。' +
        '还有能推进的工作就直接做。若已完成或需要用户，请标记 complete 或 blocked。不要重复已给出的答案。'));
    } catch {
      ctx.logger?.warn('宿主未能接收持续模式复核请求，保留本轮已有结果。');
    }
  });
  ctx.on('agent/disposed', ({ agent }) => {
    disable(agent);
    releaseCommand(agent);
  });
  ctx.effect(() => () => {
    live = false;
    for (const agent of states.keys()) disable(agent);
    for (const agent of scopedCommands.keys()) releaseCommand(agent);
  }, 'dsh-huakuai: release persistent turns');
}
