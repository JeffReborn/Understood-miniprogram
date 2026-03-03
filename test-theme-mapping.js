/**
 * 测试云函数内 interpreted_signals 英文→中文映射逻辑（与 index.js 中保持一致）
 * 运行: node test-theme-mapping.js
 */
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

var ok = true
function assert(desc, got, want) {
  if (got !== want) {
    console.error('FAIL:', desc, 'got', JSON.stringify(got), 'want', JSON.stringify(want))
    ok = false
  } else {
    console.log('OK:', desc)
  }
}

assert('emotion cautious', mapEmotionToZh('cautious'), '谨慎')
assert('emotion neutral', mapEmotionToZh('neutral'), '中性')
assert('emotion empty', mapEmotionToZh(''), '—')
assert('responsibility possible', mapResponsibilityToZh('possible'), '可能有')
assert('responsibility none', mapResponsibilityToZh('none'), '无')
assert('boundary soft', mapBoundaryToZh('soft'), '模糊')
assert('boundary clear', mapBoundaryToZh('clear'), '明确')
assert('already Chinese', mapEmotionToZh('谨慎'), '谨慎')

if (ok) {
  console.log('\nAll mapping tests passed.')
  process.exit(0)
} else {
  process.exit(1)
}
