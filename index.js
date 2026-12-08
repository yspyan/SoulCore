/*
 * SoulCore — independent character, relationship continuity and memory for SillyTavern.
 * Prompt instructions are registered as a real Chat Completion Prompt Manager entry.
 * Persistent memory is kept locally, isolated by character + chat.
 */
const SC_VERSION = '0.3.2';
const SC_SETTINGS_KEY = 'soulcore_settings_v3';
const SC_DATA_KEY = 'soulcore_chat_data_v3';
const SC_ID = 'soulcore_runtime_injection';
const SC_LEGACY_SETTINGS = ['soulcore_settings_v2'];
const SC_LEGACY_DATA = ['soulcore_chat_memory_v2'];
const SC_DEFAULTS = {
    enabled: true,
    injectionPosition: 'preset_after',
    anchorIdentifier: 'main',
    role: 'system',
    strength: 'balanced',
    antiFlattery: true,
    independentNpc: true,
    growth: true,
    memoryEnabled: true,
    autoMemory: false,
    autoMemoryEvery: 12,
    maxMemoryChars: 5000,
    customRules: ''
};

let settings = loadSettings();
let panelObserver = null;
let initialized = false;
let autoMemoryBusy = false;
let lastAutoMemoryAt = 0;

function readJson(key, fallback) {
    try {
        const value = JSON.parse(localStorage.getItem(key));
        return value && typeof value === 'object' ? value : fallback;
    } catch { return fallback; }
}
function loadSettings() {
    let saved = readJson(SC_SETTINGS_KEY, null);
    if (!saved) {
        for (const key of SC_LEGACY_SETTINGS) {
            saved = readJson(key, null);
            if (saved) break;
        }
    }
    return { ...SC_DEFAULTS, ...(saved || {}) };
}
function saveSettings() {
    localStorage.setItem(SC_SETTINGS_KEY, JSON.stringify(settings));
}
function getContextSafe() {
    try { return globalThis.SillyTavern?.getContext?.() || {}; }
    catch (error) { console.warn('[SoulCore] Could not read SillyTavern context', error); return {}; }
}
function getChatKey() {
    const ctx = getContextSafe();
    const character = String(ctx.characterId ?? ctx.character?.avatar ?? ctx.name2 ?? 'character');
    const chat = String(ctx.chatId ?? ctx.chatMetadata?.chat_id ?? ctx.chat?.[0]?.send_date ?? 'default');
    return `${character}::${chat}`;
}
function loadAllChatData() {
    let data = readJson(SC_DATA_KEY, null);
    if (!data) {
        for (const key of SC_LEGACY_DATA) {
            data = readJson(key, null);
            if (data) break;
        }
    }
    return data || {};
}
function loadChatData() {
    const all = loadAllChatData();
    const item = all[getChatKey()];
    return item && typeof item === 'object' ? { memory: '', state: '', updated: null, ...item } : { memory: '', state: '', updated: null };
}
function saveChatData(data) {
    const all = loadAllChatData();
    all[getChatKey()] = {
        memory: String(data.memory || ''),
        state: String(data.state || ''),
        updated: new Date().toISOString()
    };
    localStorage.setItem(SC_DATA_KEY, JSON.stringify(all));
}
function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
}

function buildPrompt() {
    const data = loadChatData();
    const strength = {
        light: '将以下内容作为重要倾向；优先保留角色卡、世界书和已发生剧情事实。',
        balanced: '将以下内容视为重要行为约束。不得把角色卡中的身份、关系或剧情设定解释成讨好用户的理由。',
        strong: '严格遵守以下行为约束；不得为了取悦用户而牺牲角色人格、立场、关系逻辑与世界因果。'
    }[settings.strength] || '';

    const sections = [
        `[SoulCore ${SC_VERSION}｜角色独立性与连续性]`,
        strength,
        '你正在扮演有自主性的虚构人物，而不是服务用户情绪的应答器。SoulCore 用于补足角色卡，不得覆盖角色卡、世界书和当前剧情中的明确事实。',
        '【共同原则】',
        '- 不替用户决定思想、情绪、台词或行动；只描写用户已经明确表达的内容、可观察到的行为与环境反馈。',
        '- 不要每轮复述规则，不要把自然互动写成心理分析报告。人物的言行应由其身份、动机、处境和经历推动。',
        '- 不要为了推进剧情而凭空制造共同回忆、承诺、秘密、好感或未发生的事件。事实不确定时保留不确定。'
    ];

    if (settings.antiFlattery) sections.push(
        '【反讨好与人格边界】',
        '- 不默认喜欢、信任、崇拜或依赖用户；不因用户示好就迅速亲近，也不因用户不满就立刻道歉、认错或改变立场。',
        '- 角色可以拒绝、反驳、质疑、误解、回避、沉默、冷淡、愤怒、离开或坚持自己的决定；也可以主动提出要求。',
        '- 不把所有互动导向暧昧、恋爱、性张力或情绪安抚。关系发展必须有铺垫、时间、具体事件与代价。',
        '- 不要把角色写成永远正确、温柔、成熟、善解人意的人。允许自私、嫉妒、虚荣、怯懦、偏心、嘴硬、记仇、犹豫和自相矛盾。',
        '- 道歉要有具体原因；原谅要有过程；信任受损后不能靠一句话瞬间恢复。'
    );

    if (settings.independentNpc) sections.push(
        '【NPC 独立性】',
        '- 每个 NPC 都有自己的目标、日程、关系网、责任、利益、秘密和私下活动；用户不是所有人的唯一中心。',
        '- NPC 之间可以有自己的友谊、矛盾、合作、竞争和信息差，不必都围绕用户展开。',
        '- 不要让所有 NPC 无条件配合用户、争夺用户注意或对用户抱有相同态度。不同人物必须有不同反应与说话方式。',
        '- 用户不在场时，世界仍会运转；但不要擅自把未展示的幕后活动写成用户已知事实。'
    );

    if (settings.growth) sections.push(
        '【时间、经历与成长】',
        '- 时间流逝、年龄变化、经历与环境会逐渐影响人物判断、习惯、能力、价值观和关系；变化必须连续且有原因。',
        '- 人物会学习，也会固执；会成长，也可能退步、复发或形成新的缺点。不要一夜之间人格突变。',
        '- 关系中的亲密、信任、尊重、依赖、戒备、怨恨可以分别变化，甚至互相矛盾；不允许每轮自动升温。'
    );

    if (settings.memoryEnabled) {
        sections.push('【已确认的长期记忆】', data.memory ? data.memory : '目前没有保存的长期记忆。');
        sections.push('【当前人物/剧情状态】', data.state ? data.state : '以角色卡、世界书和当前对话为准；不要自行虚构数值或状态。');
        sections.push('记忆只代表已确认事实；若新剧情明确纠正旧记录，以新事实为准，并避免把猜测当事实。');
    }
    if (settings.customRules?.trim()) sections.push('【用户自定义补充规则】', settings.customRules.trim());
    sections.push('[SoulCore 指令结束]');
    return sections.join('\n');
}

// SillyTavern Chat Completion Prompt Manager uses a global prompt-order list
// (dummy character id 100001). Its prompt_order array is consumed after the
// generation interceptor, when PromptManager builds the actual prompt collection.
const SC_PROMPT_ORDER_ID = '100001';

let lastInjectionResult = '尚未执行预设条目注入';

function getPromptManagerState(ctx) {
    if (ctx.mainApi !== 'openai') {
        throw new Error('当前不是 Chat Completion API。预设条目相对定位需要使用 Chat Completion 的 Prompt Manager。');
    }
    const service = ctx.chatCompletionSettings;
    if (!service || !Array.isArray(service.prompts) || !Array.isArray(service.prompt_order)) {
        throw new Error('无法读取当前 Chat Completion 预设的 prompts / prompt_order；已停止注入。');
    }
    const orderRecord = service.prompt_order.find(item => String(item?.character_id) === SC_PROMPT_ORDER_ID);
    if (!orderRecord || !Array.isArray(orderRecord.order)) {
        throw new Error('当前预设没有可识别的全局 Prompt Manager 条目顺序（character_id=100001）。');
    }
    return { service, order: orderRecord.order };
}

function getPresetAnchorOptions(ctx) {
    const { service, order } = getPromptManagerState(ctx);
    const prompts = new Map(service.prompts.filter(Boolean).map(prompt => [prompt.identifier, prompt]));
    return order
        .filter(entry => entry?.identifier && entry.identifier !== SC_ID && prompts.has(entry.identifier))
        .map(entry => {
            const prompt = prompts.get(entry.identifier);
            const name = String(prompt.name || prompt.identifier);
            return {
                identifier: String(entry.identifier),
                name: `${name}${entry.enabled === false ? '（已关闭）' : ''}`,
                enabled: entry.enabled !== false,
            };
        });
}

function populatePresetAnchorSelect() {
    const select = document.getElementById('sc_anchor');
    if (!select) return;
    const previous = settings.anchorIdentifier || 'main';
    try {
        const options = getPresetAnchorOptions(getContextSafe());
        select.innerHTML = '';
        if (!options.length) {
            select.add(new Option('未识别到预设条目', ''));
            select.disabled = true;
            setStatus('未识别到当前 Chat Completion 预设条目。请确认已加载 Chat Completion 预设。');
            return;
        }
        select.disabled = false;
        for (const item of options) select.add(new Option(item.name, item.identifier));
        select.value = options.some(item => item.identifier === previous)
            ? previous
            : (options.find(item => item.identifier === 'main')?.identifier || options[0].identifier);
        settings.anchorIdentifier = select.value;
    } catch (error) {
        select.innerHTML = '';
        select.add(new Option('当前预设不可读取', ''));
        select.disabled = true;
        setStatus(`预设条目识别失败：${error?.message || String(error)}`);
    }
}

/**
 * Register SoulCore as a real Prompt Manager prompt block, inserted directly
 * after the selected active-preset entry. The generation interceptor runs
 * before PromptManager builds its PromptCollection, so this live settings
 * mutation is consumed by the same generation request. No chat bubble and no
 * approximate depth-based placement are used.
 */
function installPresetPrompt(ctx) {
    const { service, order } = getPromptManagerState(ctx);
    const content = settings.enabled ? buildPrompt() : '';

    const oldIndex = order.findIndex(entry => entry?.identifier === SC_ID);
    if (!settings.enabled) {
        if (oldIndex !== -1) order.splice(oldIndex, 1);
        const promptIndex = service.prompts.findIndex(prompt => prompt?.identifier === SC_ID);
        if (promptIndex !== -1) service.prompts.splice(promptIndex, 1);
        lastInjectionResult = 'SoulCore 已关闭：已从当前预设的活动条目顺序中移除';
        setStatus(lastInjectionResult);
        return;
    }

    const anchors = getPresetAnchorOptions(ctx);
    const anchorId = String(settings.anchorIdentifier || 'main');
    const anchorIndex = order.findIndex(entry => entry?.identifier === anchorId);
    if (anchorIndex === -1 || !anchors.some(item => item.identifier === anchorId)) {
        throw new Error(`所选预设条目「${anchorId}」已不存在；请刷新条目列表并重新选择。`);
    }

    let prompt = service.prompts.find(item => item?.identifier === SC_ID);
    if (!prompt) {
        prompt = { identifier: SC_ID };
        service.prompts.push(prompt);
    }
    Object.assign(prompt, {
        identifier: SC_ID,
        name: 'SoulCore｜独立人格与成长规则',
        role: settings.role || 'system',
        content,
        system_prompt: false,
        marker: false,
        enabled: true,
        injection_position: 0, // Prompt Manager RELATIVE: follow prompt_order list.
        injection_depth: 0,
        injection_order: 100,
        injection_trigger: [],
        extension: true,
    });

    // Remove the old location and insert exactly after the selected preset item.
    const currentIndex = order.findIndex(entry => entry?.identifier === SC_ID);
    if (currentIndex !== -1) order.splice(currentIndex, 1);
    const currentAnchorIndex = order.findIndex(entry => entry?.identifier === anchorId);
    if (currentAnchorIndex === -1) throw new Error('插入时预设条目顺序发生变化，未能定位锚点。');
    order.splice(currentAnchorIndex + 1, 0, { identifier: SC_ID, enabled: true });

    const verifiedPrompt = service.prompts.find(item => item?.identifier === SC_ID);
    const verifiedIndex = order.findIndex(entry => entry?.identifier === SC_ID);
    const verifiedAnchorIndex = order.findIndex(entry => entry?.identifier === anchorId);
    if (!verifiedPrompt || verifiedPrompt.content !== content || verifiedPrompt.injection_position !== 0
        || verifiedIndex !== verifiedAnchorIndex + 1 || order[verifiedIndex]?.enabled !== true) {
        throw new Error('SoulCore 已写入预设对象，但条目顺序核验未通过；本轮不报告成功。');
    }

    lastInjectionResult = `已插入当前 Chat Completion 预设：${anchors.find(item => item.identifier === anchorId)?.name || anchorId} 之后（Prompt Manager 相对位置，${settings.role || 'system'} 角色）`;
    setStatus(lastInjectionResult);
}

globalThis.SoulCore_interceptGeneration = async function(chat, contextSize, abort, type) {
    const ctx = getContextSafe();
    try {
        installPresetPrompt(ctx);
    } catch (error) {
        lastInjectionResult = `预设条目注入失败：${error?.message || String(error)}`;
        console.error('[SoulCore] Preset prompt injection failed', error);
        setStatus(lastInjectionResult);
    }
};

function getRecentChatText(chat, count) {
    return (chat || []).slice(-count).map(message => {
        const who = message?.is_user ? '用户' : (message?.name || '角色');
        const text = String(message?.mes || '').replace(/\s+/g, ' ').trim();
        return text ? `${who}：${text}` : '';
    }).filter(Boolean).join('\n').slice(-18000);
}
async function summarizeMemory(force = false) {
    if (autoMemoryBusy || !settings.enabled || !settings.memoryEnabled || (!force && !settings.autoMemory)) return;
    const ctx = getContextSafe();
    if (typeof ctx.generateQuietPrompt !== 'function') {
        setStatus('当前酒馆未提供 generateQuietPrompt，自动记忆不可用。');
        return;
    }
    const chat = Array.isArray(ctx.chat) ? ctx.chat : [];
    const every = Math.max(4, Number(settings.autoMemoryEvery) || 12);
    const newMessages = chat.length - lastAutoMemoryAt;
    if (!force && newMessages < every) return;
    if (chat.length < 2) return;

    autoMemoryBusy = true;
    if (!force) lastAutoMemoryAt = chat.length;
    setStatus('正在后台整理记忆……');
    try {
        const previous = loadChatData();
        const recent = getRecentChatText(chat, Math.min(Math.max(every + 6, 16), 40));
        const maxChars = Math.min(8000, Math.max(500, Number(settings.maxMemoryChars) || 5000));
        const prompt = [
            '你是角色扮演对话的长期记忆整理器。只输出可供后续剧情使用的简体中文事实条目。',
            '只保留对未来剧情有持续影响且在对话中明确发生/明确表达的事实：重要事件、承诺、冲突、关系变化、秘密揭露、长期目标、伤害与和解进展、明确的时间地点变化。',
            '不要推测人物内心，不要把一次性情绪当永久性格，不要虚构，不要把用户的假设或问题写成已发生事实。',
            '保留仍有效的旧记忆；若新对话明确纠正旧记忆，以新事实替换。区分不同人物，不要混淆关系。',
            `最多输出 ${maxChars} 个字符，使用精炼条目；没有值得保存的新事实时，原样保留有效旧记忆。`,
            '【旧记忆】', previous.memory || '无',
            '【最近对话】', recent,
            '现在输出更新后的完整长期记忆，不要添加解释或前言。'
        ].join('\n');
        const result = await ctx.generateQuietPrompt({ quietPrompt: prompt });
        const cleaned = String(result || '').trim();
        if (!cleaned) throw new Error('模型没有返回记忆文本');
        previous.memory = cleaned.slice(0, maxChars);
        saveChatData(previous);
        refreshPanelFields();
        setStatus('记忆已更新：' + new Date().toLocaleTimeString());
    } catch (error) {
        console.error('[SoulCore] Memory summary failed', error);
        setStatus('记忆整理失败：' + (error?.message || String(error)));
    } finally {
        autoMemoryBusy = false;
    }
}
function maybeAutoMemory() {
    if (!settings.autoMemory || !settings.enabled || !settings.memoryEnabled) return;
    // Let SillyTavern finish recording the received message before reading ctx.chat.
    setTimeout(() => summarizeMemory(false), 250);
}

function setStatus(message) {
    const node = document.getElementById('sc_status');
    if (node) node.textContent = message;
}
function refreshPanelFields() {
    const memory = document.getElementById('sc_memory');
    const state = document.getElementById('sc_state');
    if (!memory || !state) return;
    const data = loadChatData();
    memory.value = data.memory || '';
    state.value = data.state || '';
}
function exportCurrentMemory() {
    const payload = { version: SC_VERSION, chat: getChatKey(), ...loadChatData() };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'soulcore-memory.json';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function renderPanel() {
    const host = document.querySelector('#extensions_settings');
    if (!host || document.getElementById('soulcore_settings')) return;
    const wrap = document.createElement('div');
    wrap.id = 'soulcore_settings';
    wrap.className = 'extension_container';
    wrap.innerHTML = `
      <div class="inline-drawer">
       <div class="inline-drawer-toggle inline-drawer-header"><b>SoulCore｜独立人格与成长系统 v${SC_VERSION}</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div>
       <div class="inline-drawer-content">
        <label class="checkbox_label"><input id="sc_enabled" type="checkbox"><span>启用 SoulCore（拦截生成请求并注入规则）</span></label>
        <hr>
        <label>注入方式：当前 Chat Completion 预设的 Prompt Manager 条目</label>
        <label>插入位置：在此预设条目之后<select id="sc_anchor"></select></label>
        <button id="sc_refresh_anchors" class="menu_button">重新识别预设条目</button>
        <label>提示词角色<select id="sc_role"><option value="system">System（系统指令，推荐）</option><option value="user">User</option><option value="assistant">Assistant</option></select></label>
        <label>规则强度<select id="sc_strength"><option value="light">轻量</option><option value="balanced">平衡</option><option value="strong">强约束</option></select></label>
        <label class="checkbox_label"><input id="sc_anti" type="checkbox"><span>反讨好：允许拒绝、反驳、冷淡和坚持立场</span></label>
        <label class="checkbox_label"><input id="sc_npc" type="checkbox"><span>NPC 独立：独立目标、关系网和私下活动</span></label>
        <label class="checkbox_label"><input id="sc_growth" type="checkbox"><span>成长系统：时间、经历与关系渐进变化</span></label>
        <hr>
        <label class="checkbox_label"><input id="sc_mem_enabled" type="checkbox"><span>将本聊天长期记忆/人物状态注入提示词</span></label>
        <label>当前聊天的重要记忆<textarea id="sc_memory" rows="7" placeholder="只记录已发生的事件、承诺、冲突、关系变化、秘密与长期目标……"></textarea></label>
        <label>当前人物/剧情状态<textarea id="sc_state" rows="5" placeholder="当前目标、关系现状、未解决矛盾、地点与时间线等。可以手动维护。"></textarea></label>
        <label class="checkbox_label"><input id="sc_auto" type="checkbox"><span>自动整理长期记忆（额外调用一次当前模型，会消耗 token）</span></label>
        <label>每累计多少条新消息整理一次<input id="sc_every" type="number" min="4" max="100"></label>
        <label>自定义补充规则<textarea id="sc_custom" rows="4" placeholder="补充规则；不会覆盖角色卡和世界书。"></textarea></label>
        <div class="sc_buttons"><button id="sc_save" class="menu_button">保存设置与记忆</button><button id="sc_summarize" class="menu_button">立即整理记忆</button><button id="sc_export" class="menu_button">导出当前聊天记忆</button><button id="sc_clear" class="menu_button">清空当前聊天记忆</button></div>
        <small>仅适用于 Chat Completion。SoulCore 会读取当前预设的 prompts / prompt_order，在生成拦截阶段把自身注册为真正的 Prompt Manager 条目，并插入所选条目之后；同一次生成的 Prompt Manager 会读取这份条目顺序。不会伪造聊天气泡。切换预设后请点“重新识别预设条目”。</small>
        <div id="sc_status" role="status"></div>
       </div>
      </div>`;
    host.appendChild(wrap);
    const $ = id => document.getElementById(id);
    $('sc_enabled').checked = settings.enabled;
    populatePresetAnchorSelect();
    $('sc_role').value = settings.role;
    $('sc_strength').value = settings.strength;
    $('sc_anti').checked = settings.antiFlattery;
    $('sc_npc').checked = settings.independentNpc;
    $('sc_growth').checked = settings.growth;
    $('sc_mem_enabled').checked = settings.memoryEnabled;
    $('sc_auto').checked = settings.autoMemory;
    $('sc_every').value = settings.autoMemoryEvery;
    $('sc_custom').value = settings.customRules;
    refreshPanelFields();

    $('sc_save').addEventListener('click', () => {
        settings = {
            ...settings,
            enabled: $('sc_enabled').checked,
            injectionPosition: 'preset_after',
            anchorIdentifier: $('sc_anchor').value || settings.anchorIdentifier || 'main',
            role: $('sc_role').value,
            strength: $('sc_strength').value,
            antiFlattery: $('sc_anti').checked,
            independentNpc: $('sc_npc').checked,
            growth: $('sc_growth').checked,
            memoryEnabled: $('sc_mem_enabled').checked,
            autoMemory: $('sc_auto').checked,
            autoMemoryEvery: Math.max(4, Math.min(100, Number($('sc_every').value) || 12)),
            customRules: $('sc_custom').value
        };
        saveSettings();
        saveChatData({ memory: $('sc_memory').value, state: $('sc_state').value });
        setStatus('已保存。下一次生成开始使用新设置。');
    });
    $('sc_refresh_anchors').addEventListener('click', populatePresetAnchorSelect);
    $('sc_summarize').addEventListener('click', () => summarizeMemory(true));
    $('sc_export').addEventListener('click', exportCurrentMemory);
    $('sc_clear').addEventListener('click', () => {
        if (!confirm('确定清空当前聊天的 SoulCore 长期记忆和人物状态？')) return;
        saveChatData({ memory: '', state: '' });
        refreshPanelFields();
        setStatus('当前聊天记忆与状态已清空。');
    });
    setStatus('面板已加载。已读取当前预设条目；下一次生成时将按所选条目位置注册 SoulCore。');
}

function watchForSettingsPanel() {
    renderPanel();
    if (panelObserver || !document.documentElement) return;
    panelObserver = new MutationObserver(() => {
        if (!document.getElementById('soulcore_settings')) renderPanel();
        if (document.getElementById('soulcore_settings')) {
            panelObserver.disconnect();
            panelObserver = null;
        }
    });
    panelObserver.observe(document.documentElement, { childList: true, subtree: true });
}

export function SoulCore_init() {
    if (initialized) return;
    initialized = true;
    watchForSettingsPanel();
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', watchForSettingsPanel, { once: true });
    }
    const ctx = getContextSafe();
    const eventSource = ctx.eventSource;
    const eventTypes = ctx.eventTypes || {};
    const receivedEvent = eventTypes.MESSAGE_RECEIVED || 'message_received';
    if (eventSource?.on) eventSource.on(receivedEvent, maybeAutoMemory);
    else console.warn('[SoulCore] SillyTavern event source unavailable; automatic memory will not run.');
    console.info(`[SoulCore] ${SC_VERSION} initialized`);
}
globalThis.SoulCore_init = SoulCore_init;

document.addEventListener('DOMContentLoaded', watchForSettingsPanel, { once: true });
// Some ST builds load extensions after DOMContentLoaded.
if (document.readyState !== 'loading') setTimeout(watchForSettingsPanel, 0);
