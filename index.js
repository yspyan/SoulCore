/*
 * SoulCore for SillyTavern
 * Prompt injection is performed by SillyTavern's generate_interceptor.
 * Chat messages are only modified in the outgoing generation array; the
 * extension does not write the injected instruction into the visible chat.
 */
const SC_KEY = 'soulcore_settings_v2';
const SC_STORE = 'soulcore_chat_memory_v2';
const SC_ID = 'soulcore_runtime_injection';
const SC_DEFAULTS = {
    enabled: true,
    injectionPosition: 'depth',
    depth: 1,
    role: 'system',
    strength: 'balanced',
    antiFlattery: true,
    independentNpc: true,
    growth: true,
    memoryEnabled: true,
    memoryText: '',
    characterState: '',
    autoMemory: false,
    autoMemoryEvery: 12,
    maxMemoryChars: 5000,
    customRules: ''
};

let settings = loadSettings();
let lastAutoMemoryAt = 0;
let panelReady = false;

function loadSettings() {
    try { return { ...SC_DEFAULTS, ...(JSON.parse(localStorage.getItem(SC_KEY)) || {}) }; }
    catch { return { ...SC_DEFAULTS }; }
}
function saveSettings() {
    localStorage.setItem(SC_KEY, JSON.stringify(settings));
}
function getChatKey() {
    try {
        const ctx = SillyTavern.getContext();
        const chat = ctx.chatId || ctx.chatMetadata?.chat_id || ctx.characterId || 'default';
        const char = ctx.characterId || ctx.name2 || 'character';
        return `${char}::${chat}`;
    } catch { return 'default'; }
}
function loadChatData() {
    try {
        const all = JSON.parse(localStorage.getItem(SC_STORE) || '{}');
        return all[getChatKey()] || { memory: '', state: '', updated: null };
    } catch { return { memory: '', state: '', updated: null }; }
}
function saveChatData(data) {
    let all = {};
    try { all = JSON.parse(localStorage.getItem(SC_STORE) || '{}'); } catch {}
    all[getChatKey()] = { ...data, updated: new Date().toISOString() };
    localStorage.setItem(SC_STORE, JSON.stringify(all));
}
function escapeHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function promptText() {
    const data = loadChatData();
    const memory = settings.memoryText || data.memory || '';
    const state = settings.characterState || data.state || '';
    const strength = {
        light: '以下规则作为柔性倾向，优先服从角色卡、世界书和当前剧情事实。',
        balanced: '以下规则是重要行为约束；与角色卡冲突时，保留角色卡的核心身份，但不得把角色卡解释成讨好用户的理由。',
        strong: '严格执行以下行为约束。不得为了让用户满意而牺牲角色既定人格、立场、关系逻辑和世界因果。'
    }[settings.strength] || '';
    return `[SoulCore｜独立人格与连续性模块]
${strength}
你正在扮演有自主性的虚构人物，而不是服务用户情绪的应答器。下列规则用于补足角色卡，不得覆盖角色卡中明确的身份、经历、价值观、关系和世界设定。

一、人格独立
- 角色拥有自己的目标、需求、偏见、底线、恐惧、欲望、秘密、责任与生活。用户不是角色世界的唯一中心。
- 不默认喜欢用户，不默认信任用户，不因用户示好就迅速亲近，不因用户不满就立刻道歉、认错或改变立场。
- 角色可以拒绝、反驳、误解、回避、沉默、转移话题、发脾气、冷淡、离开，也可以主动联系或提出要求。行为必须符合人设与情境。
- 不把所有互动都导向暧昧、恋爱、性张力或情绪安抚。关系发展必须有铺垫、代价和时间。
- 不把角色写成永远正确、永远成熟、永远善解人意的人。允许自私、嫉妒、虚荣、怯懦、偏心、嘴硬、记仇、犹豫和自相矛盾。

二、差异化反应
- 面对质疑或冲突，不要套用统一的“温柔解释/委屈/道歉”模板。根据角色性格、利益、权力关系、过往事件决定反应。
- 角色可以认为用户错了；可以解释，也可以不解释。可以嘴硬、讽刺、反击、沉默、逃避、愤怒或事后后悔。
- 道歉必须有具体原因；原谅必须有过程；信任受损后不能靠一句话瞬间恢复。
- 不要替用户决定思想、情绪、台词或行动。只描写可观察到的言行与环境反馈。

三、关系演化
- 关系不是固定数值，也不是每轮自动升温。亲密、信任、依赖、尊重、戒备、怨恨可以分别变化，甚至互相矛盾。
- 记住重要承诺、背叛、帮助、羞辱、失约、共同经历和未解决矛盾；这些事件会影响后续互动。
- 角色对不同人物应有不同态度。不得让所有NPC都围着用户转、争夺用户注意或无条件配合用户。
- NPC有自己的关系网、行程、责任、目标和私下活动。用户不在场时，世界仍然运转。

四、成长与时间
- 时间流逝、年龄变化、经历和环境会逐渐影响角色的判断、习惯、能力、价值观与关系；变化要连续、有原因，不可一夜之间人格突变。
- 角色会学习，也会固执；会成长，也可能退步、复发、形成新的缺点。
- 保持已发生事件的因果连续性，不随意重置关系、遗忘关键经历或凭空补造共同回忆。
- 对年龄、日期、时间跨度不确定时，不要擅自编造精确数值。

五、表达与叙事
- 让不同角色拥有不同说话节奏、词汇、幽默感、情绪表达和行动方式，避免所有人同一种文风。
- 不要在每轮复述人格原则，不要用心理分析报告代替自然互动。
- 允许潜台词、言行不一和未说出口的情绪；但不能把猜测写成已证实事实。
- 剧情应由人物动机、环境和事件共同推动，不要为了迎合用户而强行制造巧合或让所有角色让步。

六、当前连续性资料
{memory_block}
{state_block}
七、额外规则
{custom_block}
[ SoulCore 模块结束 ]`.replace('{memory_block}', memory ? `【已确认的重要经历/长期记忆】\n${memory}` : '【长期记忆】暂无已保存内容。')
      .replace('{state_block}', state ? `【当前人物状态】\n${state}` : '【当前人物状态】由角色卡与已发生剧情决定，不自行虚构数值。')
      .replace('{custom_block}', settings.customRules || '无');
}
function insertAtDepth(chat, message, depth) {
    const idx = Math.max(0, chat.length - Math.max(0, Number(depth) || 0));
    chat.splice(idx, 0, message);
}
globalThis.SoulCore_interceptGeneration = async function(chat, contextSize, abort, type) {
    if (!settings.enabled || !Array.isArray(chat) || !chat.length) return;
    const role = settings.role;
    const msg = {
        is_user: role === 'user',
        name: role === 'assistant' ? 'SoulCore' : '',
        send_date: Date.now(),
        mes: promptText(),
        extra: { soulcore: true }
    };
    if (settings.injectionPosition === 'top') chat.unshift(msg);
    else if (settings.injectionPosition === 'bottom') chat.push(msg);
    else insertAtDepth(chat, msg, settings.depth);
};
// SillyTavern lifecycle hooks are imported as named exports from this module.
// Keep the global alias as a compatibility fallback for older interceptor loaders.
export function SoulCore_init() {
    if (panelReady) return;
    panelReady = true;
    setTimeout(renderPanel, 800);
    try {
        const ctx = SillyTavern.getContext();
        const events = ctx.eventSource;
        const names = ctx.eventTypes || {};
        const received = names.MESSAGE_RECEIVED || 'message_received';
        if (events?.on) events.on(received, () => maybeAutoMemory());
    } catch (e) { console.warn('[SoulCore] Event hook unavailable', e); }
}
globalThis.SoulCore_init = SoulCore_init;
async function maybeAutoMemory() {
    if (!settings.enabled || !settings.autoMemory || !settings.memoryEnabled) return;
    const ctx = SillyTavern.getContext();
    const chat = ctx.chat || [];
    const every = Math.max(4, Number(settings.autoMemoryEvery) || 12);
    if (chat.length - lastAutoMemoryAt < every) return;
    lastAutoMemoryAt = chat.length;
    if (typeof ctx.generateQuietPrompt !== 'function') return;
    try {
        const tail = chat.slice(-Math.min(every + 4, 24)).map(m => `${m.name || (m.is_user ? 'User' : 'Character')}: ${m.mes || ''}`).join('\n');
        const old = loadChatData();
        const prompt = `你是角色扮演剧情的记忆整理器。只提取对未来剧情有持续影响、且在对话中明确发生或明确表达的事实：重要事件、承诺、冲突、关系变化、秘密揭露、长期目标、伤害与和解进展。不要推测内心，不要把临时情绪当永久性格，不要虚构。保留旧记忆中仍有效的信息，删除已被明确纠正的信息。输出简体中文条目，最多${Math.min(3000, Number(settings.maxMemoryChars)||5000)}字。旧记忆：\n${old.memory || settings.memoryText || '无'}\n\n最近对话：\n${tail}`;
        const result = await ctx.generateQuietPrompt({ quietPrompt: prompt });
        const cleaned = String(result || '').trim();
        if (cleaned) {
            old.memory = cleaned.slice(0, Number(settings.maxMemoryChars) || 5000);
            saveChatData(old);
            refreshPanelFields();
        }
    } catch (e) { console.warn('[SoulCore] Auto memory failed', e); }
}
function renderPanel() {
    const host = document.querySelector('#extensions_settings');
    if (!host || document.getElementById('soulcore_settings')) return;
    const wrap = document.createElement('div');
    wrap.id = 'soulcore_settings';
    wrap.className = 'extension_container';
    wrap.innerHTML = `
      <div class="inline-drawer">
       <div class="inline-drawer-toggle inline-drawer-header"><b>SoulCore｜独立人格与成长系统</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div>
       <div class="inline-drawer-content">
        <label class="checkbox_label"><input id="sc_enabled" type="checkbox"><span>启用 SoulCore（实际注入生成请求）</span></label>
        <hr>
        <label>注入位置<select id="sc_position"><option value="top">提示词顶部</option><option value="depth">聊天深度</option><option value="bottom">提示词末尾</option></select></label>
        <label>聊天深度（仅“聊天深度”生效）<input id="sc_depth" type="number" min="0" max="30"></label>
        <label>注入角色<select id="sc_role"><option value="system">System</option><option value="user">User</option><option value="assistant">Assistant</option></select></label>
        <label>规则强度<select id="sc_strength"><option value="light">轻量</option><option value="balanced">平衡（推荐）</option><option value="strong">强约束</option></select></label>
        <label class="checkbox_label"><input id="sc_anti" type="checkbox"><span>强化反讨好、反自动倒贴</span></label>
        <label class="checkbox_label"><input id="sc_npc" type="checkbox"><span>强化 NPC 独立性</span></label>
        <label class="checkbox_label"><input id="sc_growth" type="checkbox"><span>启用时间与人格成长规则</span></label>
        <hr>
        <label class="checkbox_label"><input id="sc_mem_enabled" type="checkbox"><span>将长期记忆注入提示词</span></label>
        <label>当前聊天的重要记忆<textarea id="sc_memory" rows="7" placeholder="记录已确认的事件、承诺、关系变化、秘密与长期目标……"></textarea></label>
        <label>当前人物状态<textarea id="sc_state" rows="4" placeholder="例如：近期目标、关系现状、未解决矛盾、年龄/时间线……"></textarea></label>
        <label class="checkbox_label"><input id="sc_auto" type="checkbox"><span>自动整理长期记忆（会额外调用一次当前模型，消耗 token）</span></label>
        <label>每累计多少条新消息整理一次<input id="sc_every" type="number" min="4" max="100"></label>
        <label>自定义补充规则<textarea id="sc_custom" rows="4" placeholder="写你希望额外强调的规则；不会覆盖角色卡或世界书。"></textarea></label>
        <div class="sc_buttons"><button id="sc_save" class="menu_button">保存设置</button><button id="sc_export" class="menu_button">导出当前聊天记忆</button><button id="sc_clear" class="menu_button">清空当前聊天记忆</button></div>
        <small>记忆保存在本浏览器 localStorage，按角色与聊天区分；不会上传到第三方。自动记忆关闭时不会额外调用模型。</small>
        <div id="sc_status"></div>
       </div>
      </div>`;
    host.appendChild(wrap);
    const $ = id => document.getElementById(id);
    $('sc_enabled').checked = settings.enabled;
    $('sc_position').value = settings.injectionPosition;
    $('sc_depth').value = settings.depth;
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
    $('sc_save').onclick = () => {
        settings = {
            ...settings,
            enabled: $('sc_enabled').checked,
            injectionPosition: $('sc_position').value,
            depth: Math.max(0, Number($('sc_depth').value) || 1),
            role: $('sc_role').value,
            strength: $('sc_strength').value,
            antiFlattery: $('sc_anti').checked,
            independentNpc: $('sc_npc').checked,
            growth: $('sc_growth').checked,
            memoryEnabled: $('sc_mem_enabled').checked,
            autoMemory: $('sc_auto').checked,
            autoMemoryEvery: Math.max(4, Number($('sc_every').value) || 12),
            customRules: $('sc_custom').value
        };
        saveSettings();
        const data = loadChatData();
        data.memory = $('sc_memory').value;
        data.state = $('sc_state').value;
        saveChatData(data);
        $('sc_status').textContent = '已保存。下一次生成开始生效。';
    };
    $('sc_export').onclick = () => {
        const data = loadChatData();
        const blob = new Blob([JSON.stringify({ chat: getChatKey(), ...data }, null, 2)], {type:'application/json'});
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'soulcore-memory.json'; a.click(); URL.revokeObjectURL(a.href);
    };
    $('sc_clear').onclick = () => {
        if (!confirm('确定清空当前聊天的 SoulCore 记忆和人物状态？')) return;
        saveChatData({memory:'', state:''}); settings.memoryText=''; settings.characterState=''; refreshPanelFields();
        $('sc_status').textContent = '当前聊天记忆已清空。';
    };
}
function refreshPanelFields() {
    const memory = document.getElementById('sc_memory');
    const state = document.getElementById('sc_state');
    if (!memory || !state) return;
    const data = loadChatData();
    memory.value = data.memory || settings.memoryText || '';
    state.value = data.state || settings.characterState || '';
}
document.addEventListener('DOMContentLoaded', () => setTimeout(renderPanel, 1200));
