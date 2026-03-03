// CommonJS only — no optional chaining, no nullish coalescing (Node 12 safe)
const tcb = require('@cloudbase/node-sdk')

const SCENARIOS = new Set(['workplace', 'social', 'relationship'])

// ── Helpers ──────────────────────────────────────────────────────────────────

function extractJson(text) {
  if (!text) return null
  try { return JSON.parse(text) } catch (_) {}
  var start = text.indexOf('{')
  var end = text.lastIndexOf('}')
  if (start === -1 || end === -1 || end <= start) return null
  var slice = text.slice(start, end + 1)
  try { return JSON.parse(slice) } catch (_) {}
  // vision 有时返回非法 JSON：含 // 注释、或字符串内未转义换行，导致解析失败。做一次清洗再试。
  var cleaned = sanitizeJsonString(slice)
  if (cleaned !== slice) {
    try { return JSON.parse(cleaned) } catch (_) {}
  }
  return null
}

// 清洗模型返回的“类 JSON”字符串，便于 JSON.parse：去掉 // 注释、把字符串内未转义换行转为 \\n
function sanitizeJsonString(s) {
  if (typeof s !== 'string') return s
  // 去掉行尾或整行的 // 注释（避免误伤 "http://..." 等，只处理逗号后或行首的 //）
  s = s.replace(/,(\s*)\/\/[^\n]*/g, ',')
  s = s.replace(/\n\s*\/\/[^\n]*/g, '\n')
  // 字符串内的未转义换行：按 " 切分，奇数段视为在双引号内，将 \n 转为 \\n
  var parts = s.split('"')
  for (var i = 1; i < parts.length; i += 2) {
    parts[i] = parts[i].replace(/\r\n/g, '\\n').replace(/\n/g, '\\n').replace(/\r/g, '\\r')
  }
  return parts.join('"')
}

// 从 vision 返回的 JSON 中统一提取对话文本。vision 可能用不同字段名（dialogue_text / conversation / chat / messages 等），此处做兼容。
function getDialogueTextFromVisionJson(obj) {
  if (!obj || typeof obj !== 'object') return null

  // 1）优先使用约定字段
  var s = obj.dialogue_text
  if (typeof s === 'string' && s.trim()) return s.trim()

  // 2）常见“对话列表”字段名（中英文均兼容，vision 有时返回中文键名）
  var listKeys = [
    'conversation', 'chat', 'messages', 'dialogue', 'content',
    'items', 'lines', 'texts', 'list', 'data', 'records',
    '聊天内容', '对话', '消息', '对话内容', '内容列表'
  ]
  for (var k = 0; k < listKeys.length; k++) {
    var arr = obj[listKeys[k]]
    if (!Array.isArray(arr) || arr.length === 0) continue
    var parts = collectTextFromMessageArray(arr)
    if (parts.length > 0) return '对话内容：\n' + parts.map(function (p, i) { return (i + 1) + '）' + p }).join('\n')
  }

  // 3）遍历所有键，找“元素带 text/content/message 的数组”
  var keys = Object.keys(obj)
  for (var i = 0; i < keys.length; i++) {
    var val = obj[keys[i]]
    if (!Array.isArray(val) || val.length === 0) continue
    var parts = collectTextFromMessageArray(val)
    if (parts.length > 0) return '对话内容：\n' + parts.map(function (p, j) { return (j + 1) + '）' + p }).join('\n')
  }

  return null
}

function collectTextFromMessageArray(arr) {
  var parts = []
  var textKeys = ['text', 'content', 'message', 'msg', 'body', '内容', '文本', '消息']
  for (var i = 0; i < arr.length; i++) {
    var item = arr[i]
    if (!item || typeof item !== 'object') continue
    for (var j = 0; j < textKeys.length; j++) {
      var v = item[textKeys[j]]
      if (typeof v === 'string' && v.trim()) {
        parts.push(v.trim())
        break
      }
    }
  }
  return parts
}

// Coerce LLM output into the exact schema the front-end expects.
// The LLM sometimes returns strings instead of arrays, flat arrays instead of
// objects, etc.  This function fixes all known mis-shapes without throwing.
function normalizeAnalysis(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null

  // ── signal_scores ──
  if (!raw.signal_scores || typeof raw.signal_scores !== 'object') {
    raw.signal_scores = { tone_intensity: 1, warmth: 1, distance: 1, pressure: 1 }
  }
  var ss = raw.signal_scores
  ss.tone_intensity = clamp(ss.tone_intensity)
  ss.warmth         = clamp(ss.warmth)
  ss.distance       = clamp(ss.distance)
  ss.pressure       = clamp(ss.pressure)

  // ── interpreted_signals ──
  // LLM often returns a single descriptive string instead of the object
  if (typeof raw.interpreted_signals === 'string') {
    raw.interpreted_signals = {
      emotion_tendency:    raw.interpreted_signals,
      responsibility_shift: '—',
      boundary_signal:     '—'
    }
  } else if (!raw.interpreted_signals || typeof raw.interpreted_signals !== 'object') {
    raw.interpreted_signals = {
      emotion_tendency: '—', responsibility_shift: '—', boundary_signal: '—'
    }
  }
  // 统一转为中文展示（模型可能返回英文枚举）
  raw.interpreted_signals.emotion_tendency = mapEmotionToZh(raw.interpreted_signals.emotion_tendency)
  raw.interpreted_signals.responsibility_shift = mapResponsibilityToZh(raw.interpreted_signals.responsibility_shift)
  raw.interpreted_signals.boundary_signal = mapBoundaryToZh(raw.interpreted_signals.boundary_signal)

  // ── plain_language ──  must be string[]
  raw.plain_language = toStringArray(raw.plain_language, '。')

  // ── what_to_verify ── must be string[]
  raw.what_to_verify = toStringArray(raw.what_to_verify, '、')

  // ── safe_reply_templates ──
  // LLM sometimes returns a flat string[], sometimes correct object
  if (Array.isArray(raw.safe_reply_templates)) {
    var all = raw.safe_reply_templates.filter(function(s) { return typeof s === 'string' })
    var n = Math.ceil(all.length / 3)
    raw.safe_reply_templates = {
      low_risk:  all.slice(0, n),
      balanced:  all.slice(n, n * 2),
      assertive: all.slice(n * 2)
    }
  } else if (!raw.safe_reply_templates || typeof raw.safe_reply_templates !== 'object') {
    raw.safe_reply_templates = { low_risk: [], balanced: [], assertive: [] }
  } else {
    raw.safe_reply_templates.low_risk  = ensureArray(raw.safe_reply_templates.low_risk)
    raw.safe_reply_templates.balanced  = ensureArray(raw.safe_reply_templates.balanced)
    raw.safe_reply_templates.assertive = ensureArray(raw.safe_reply_templates.assertive)
  }

  // ── safety_flags ──
  if (Array.isArray(raw.safety_flags) || !raw.safety_flags ||
      typeof raw.safety_flags !== 'object') {
    raw.safety_flags = { sensitive: false, reason: '' }
  }
  if (typeof raw.safety_flags.sensitive !== 'boolean') {
    raw.safety_flags.sensitive = !!raw.safety_flags.sensitive
  }
  if (typeof raw.safety_flags.reason !== 'string') {
    raw.safety_flags.reason = ''
  }

  // ── scenario_match ──
  var scenarioVal = (raw.scenario && String(raw.scenario).trim()) || 'workplace'
  if (!raw.scenario_match || typeof raw.scenario_match !== 'object') {
    raw.scenario_match = {
      selected: scenarioVal,
      inferred: scenarioVal,
      match_score: 100,
      comment: ''
    }
  } else {
    if (typeof raw.scenario_match.selected !== 'string' || !raw.scenario_match.selected.trim()) {
      raw.scenario_match.selected = scenarioVal
    }
    if (typeof raw.scenario_match.inferred !== 'string' || !raw.scenario_match.inferred.trim()) {
      raw.scenario_match.inferred = scenarioVal
    }
    var scoreNum = parseInt(raw.scenario_match.match_score, 10)
    raw.scenario_match.match_score = isNaN(scoreNum) ? 100 : Math.min(100, Math.max(0, scoreNum))
    if (typeof raw.scenario_match.comment !== 'string') {
      raw.scenario_match.comment = ''
    }
  }

  // ── disclaimer ──
  if (typeof raw.disclaimer !== 'string' || !raw.disclaimer.trim()) {
    raw.disclaimer = '本结果仅供娱乐与参考，不可替代专业心理咨询或人际建议。不构成法律、医疗、财务等专业建议，请结合实际情况自行判断。'
  }

  return raw
}

function clamp(v) {
  var n = parseInt(v, 10)
  if (isNaN(n)) return 1
  return Math.min(5, Math.max(1, n))
}

// Convert a string or array value to a proper string[].
// If it's a string, split on `sep` and clean up.
function toStringArray(val, sep) {
  if (Array.isArray(val)) {
    return val.map(function(s) { return String(s) }).filter(function(s) { return s.trim() })
  }
  if (typeof val === 'string' && val.trim()) {
    return val.split(sep).map(function(s) { return s.trim() }).filter(function(s) { return s })
  }
  return []
}

function ensureArray(val) {
  if (Array.isArray(val)) return val
  if (typeof val === 'string' && val.trim()) return [val]
  return []
}

// 英文枚举 → 中文，保证前端只展示中文
var EMOTION_ZH = { neutral: '中性', positive: '积极', cautious: '谨慎', cold: '冷淡', annoyed: '不耐烦', testing: '试探' }
var RESPONSIBILITY_ZH = { none: '无', possible: '可能有', clear: '明显' }
var BOUNDARY_ZH = { none: '无', soft: '模糊', clear: '明确' }

function mapEmotionToZh(v) {
  if (typeof v !== 'string' || !v.trim()) return '—'
  var key = v.trim().toLowerCase()
  return EMOTION_ZH[key] || v
}

function mapResponsibilityToZh(v) {
  if (typeof v !== 'string' || !v.trim()) return '—'
  var key = v.trim().toLowerCase()
  return RESPONSIBILITY_ZH[key] || v
}

function mapBoundaryToZh(v) {
  if (typeof v !== 'string' || !v.trim()) return '—'
  var key = v.trim().toLowerCase()
  return BOUNDARY_ZH[key] || v
}

// ── System prompt ─────────────────────────────────────────────────────────────
// Provide a concrete filled-in example so the LLM knows EXACTLY what structure
// and types to use — plain prose descriptions are not enough.
var SYSTEM_PROMPT = '你是一个短信/聊天信号分析助手。\n' +
  '只输出 JSON，禁止输出 markdown 代码块、解释文字、前缀或后缀。\n' +
  '严格按照下面的 JSON 结构和字段类型输出，不得更改任何字段名或类型：\n' +
  '{\n' +
  '  "input_summary": "一句话描述输入内容（string）",\n' +
  '  "scenario": "workplace",\n' +
  '  "scenario_match": {\n' +
  '    "selected": "workplace",\n' +
  '    "inferred": "workplace",\n' +
  '    "match_score": 85,\n' +
  '    "comment": "对话涉及工作汇报与任务安排，与职场场景高度吻合。"\n' +
  '  },\n' +
  '  "signal_scores": {\n' +
  '    "tone_intensity": 3,\n' +
  '    "warmth": 2,\n' +
  '    "distance": 3,\n' +
  '    "pressure": 4\n' +
  '  },\n' +
  '  "interpreted_signals": {\n' +
  '    "emotion_tendency": "谨慎",\n' +
  '    "responsibility_shift": "可能有",\n' +
  '    "boundary_signal": "模糊"\n' +
  '  },\n' +
  '  "plain_language": ["解析要点1", "解析要点2", "解析要点3"],\n' +
  '  "what_to_verify": ["待确认问题1", "待确认问题2"],\n' +
  '  "safe_reply_templates": {\n' +
  '    "low_risk": ["低风险回复1", "低风险回复2"],\n' +
  '    "balanced": ["平衡回复1", "平衡回复2"],\n' +
  '    "assertive": ["明确回复1", "明确回复2"]\n' +
  '  },\n' +
  '  "safety_flags": {\n' +
  '    "sensitive": false,\n' +
  '    "reason": ""\n' +
  '  },\n' +
  '  "disclaimer": "本结果仅供娱乐与参考，不可替代专业心理咨询或人际建议。"\n' +
  '}\n' +
  '重要约束：\n' +
  '- interpreted_signals 必须是包含三个字段的对象，三个字段的值请用中文输出（如情绪倾向：中性/积极/谨慎/冷淡/不耐烦/试探；责任推卸：无/可能有/明显；边界信号：无/模糊/明确）\n' +
  '- plain_language 和 what_to_verify 必须是字符串数组（每条一个元素），不能是整段字符串\n' +
  '- safe_reply_templates 必须包含 low_risk / balanced / assertive 三个键，每个键对应字符串数组\n' +
  '- safety_flags 必须是包含 sensitive(boolean) 和 reason(string) 的对象\n' +
  '- signal_scores 各字段值必须是 1~5 的整数\n' +
  '- scenario 只能是 workplace / social / relationship\n' +
  '- scenario_match 为语境匹配判断，必须包含四字段：selected（用户所选场景，与输入中的 scenario 一致）、inferred（你根据对话内容推断的真实语境）、match_score（0~100 整数，表示所选场景与内容匹配程度）、comment（一句中文说明）。\n' +
  '语境推断规则（必须严格按以下标准判断 inferred 与 match_score）：\n' +
  '· workplace（职场）：对话涉及工作职责、上下级、同事协作、任务/项目/汇报、KPI/考核/绩效、会议/日程、请假/调岗/离职、邮件/钉钉/企微等办公沟通、商务对接、职业身份相关话题。若内容明显为工作场景则 inferred 为 workplace。\n' +
  '· social（社交）：对话为朋友/熟人之间的非工作非恋爱日常：约饭/聚会/出游、兴趣分享、八卦闲聊、帮小忙/人情往来、生活琐事、无明确恋爱或职场目的。若内容为平等社交、无权力关系则 inferred 为 social。\n' +
  '· relationship（情感）：对话涉及恋爱、暧昧、亲密关系、表白/拒绝、吃醋/占有、关心/依赖、亲昵称呼（宝贝/老公等）、约会/纪念日、分手/复合、情感诉求与边界。若内容明显为亲密关系则 inferred 为 relationship。\n' +
  '· match_score：selected 与 inferred 一致且内容典型则 80~100；一致但内容边界模糊则 60~79；不一致则按偏离程度给 0~59（完全错配给 10~30，部分相关给 40~55）。\n'

// 图片输入时的 system prompt：只负责把截图里的对话内容提取成完整文本，不做分析
var SYSTEM_PROMPT_IMAGE = '你是一个对话截图/聊天截图识别助手，只负责【从图片中提取出完整的对话文本】，不做任何情绪或建议分析。\n' +
  '用户上传的是一张包含聊天气泡的截图，你需要认真观察对话顺序、谁说了什么，并把所有能看清的对话内容按顺序写成一段多轮对话文本。\n' +
  '只输出 JSON，禁止输出 markdown 代码块、解释文字、前缀或后缀。\n' +
  '严格按照下面的 JSON 结构和字段类型输出，不得更改任何字段名或类型：\n' +
  '{\n' +
  '  "dialogue_text": "多轮对话的完整文本（string）"\n' +
  '}\n' +
  '输出要求：\n' +
  '- 按时间顺序，把截图里能看清的每一句话都写出来；\n' +
  '- 建议使用“甲：……\\n乙：……”或“我：……\\n对方：……”的格式标注说话人，只要角色区分清楚即可；\n' +
  '- 可以省略电量、时间、电池图标等 UI 元素，只保留真正的对话内容；\n' +
  '- 若图片模糊或无法识别对话内容，也必须输出合法 JSON，并在 dialogue_text 中用中文说明“图片模糊，无法识别对话内容”。\n'

// ── Main ──────────────────────────────────────────────────────────────────────

exports.main = async function (event) {
  console.log('✅ generateAnalysis start', {
    keys: event ? Object.keys(event) : []
  })

  try {
    console.log('✅ tcb.init...')
    const app = tcb.init({
      env: process.env.TCB_ENV || process.env.SCF_NAMESPACE
    })

    console.log('✅ app.ai()...')
    const ai = app.ai()

    // Normalize params
    const rawInput = ((event && (event.text || event.input)) || '').toString().trim()
    const imageBase64 = (event && event.imageBase64) ? String(event.imageBase64).trim() : ''
    const scenarioRaw = ((event && event.scenario) || 'workplace').toString()
    const scenario = SCENARIOS.has(scenarioRaw) ? scenarioRaw : 'workplace'

    const isImage = imageBase64.length > 0

    // 统一的分析输入：文字模式下来自用户输入，图片模式下来自图生文提取的对话文本
    var analysisInput = ''

    if (isImage) {
      // 图片分支：先用 hunyuan-vision 提取完整对话文本
      console.log('✅ params ok (image)', { scenario: scenario, imageLen: imageBase64.length })
      const visionModel = ai.createModel('hunyuan-custom')

      var imageMessages = [
        { role: 'system', content: SYSTEM_PROMPT_IMAGE },
        {
          role: 'user',
          content: [
            { type: 'text', text: 'scenario: ' + scenario + '\n请识别这张对话截图中的聊天内容，并严格按要求输出 JSON。' },
            { type: 'image_url', image_url: { url: imageBase64 } }
          ]
        }
      ]

      console.log('✅ calling hunyuan-vision for dialogue extraction...')
      var visionRes = await visionModel.generateText({
        model: 'hunyuan-vision',
        messages: imageMessages
      })

      var visionText = (
        (visionRes && visionRes.text) ||
        (visionRes && visionRes.outputText) ||
        (visionRes && visionRes.choices && visionRes.choices[0] && visionRes.choices[0].message && visionRes.choices[0].message.content) ||
        ''
      )

      var visionJson = extractJson(visionText)
      if (!visionJson || typeof visionJson !== 'object') {
        console.log('❌ vision extractJson failed', { hasText: !!visionText })
        return {
          ok: false,
          error: '无法从图片中提取对话文本，请尝试更清晰的截图或改用文字输入。',
          raw_text: visionText || null
        }
      }

      // 统一从 vision JSON 中提取对话文本（兼容 dialogue_text / conversation / chat / messages 等任意字段名）
      var dialogueText = getDialogueTextFromVisionJson(visionJson)

      if (!dialogueText) {
        console.log('❌ vision dialogue_text missing or empty (after fallback)')
        return {
          ok: false,
          error: '图片中的对话内容识别结果为空，请确认截图中包含清晰的聊天记录。',
          raw_text: visionText || null
        }
      }

      analysisInput = dialogueText
      console.log('✅ dialogue extracted', { length: analysisInput.length })
    } else {
      // 文字分支：直接使用用户输入
      if (!rawInput) {
        return { ok: false, error: 'Missing input/text' }
      }
      console.log('✅ params ok (text)', { scenario: scenario, inputLen: rawInput.length })
      analysisInput = rawInput
    }

    // 第二步：使用文字分析模型，对 analysisInput 做统一的信号分析
    const analysisModel = ai.createModel('hunyuan-exp')
    var user = 'scenario: ' + scenario + '\ninput: ' + analysisInput

    console.log('✅ calling hunyuan (text analysis)...')
    var analysisRes = await analysisModel.generateText({
      model: 'hunyuan-turbos-latest',
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: user }
      ]
    })

    var text = (
      (analysisRes && analysisRes.text) ||
      (analysisRes && analysisRes.outputText) ||
      (analysisRes && analysisRes.choices && analysisRes.choices[0] && analysisRes.choices[0].message && analysisRes.choices[0].message.content) ||
      ''
    )

    var raw = extractJson(text)
    var analysis = normalizeAnalysis(raw)

    console.log('✅ hunyuan ok', { hasText: !!text, parsed: !!raw, normalized: !!analysis })

    return {
      ok: true,
      analysis: analysis || null,
      raw_text: analysis ? null : text,
      usage: (analysisRes && analysisRes.usage) || null
    }

  } catch (err) {
    console.error('❌ generateAnalysis crash:', err)
    var msg = typeof err === 'string'
      ? err
      : (err && err.message) || JSON.stringify(err)
    if (String(msg).indexOf('401') !== -1 || String(msg).toLowerCase().indexOf('unauthorized') !== -1) {
      msg = 'IMAGE_UNAUTHORIZED:当前环境未开通混元视觉（图生文）能力，请使用文字输入，或前往腾讯云控制台开通混元大模型「拍照解题」服务。'
    }
    return { ok: false, error: msg }
  }
}
