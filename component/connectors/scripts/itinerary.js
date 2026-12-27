// One revision for the whole read. A partial snapshot cannot establish the
// next departure or prove that an itinerary has no conflicts.
function snapshot(sdk, input) {
  const trips = sdk.storage.query('trips', {
    fields: ['id', 'title', 'archived'], limit: 500, sort: 'title'
  })
  const state = {revision: trips.revision, trips: [], items: [], partial: trips.total > trips.items.length}
  if (state.partial) return state
  const active = trips.items.filter(t => !t.archived)
  if (input.mode === 'timeline') {
    state.trips = active.filter(t => !input.trip || input.trip === t.id)
  } else if (input.mode === 'next') {
    state.trips = active
  } else {
    const query = input.query.trim().toLowerCase()
    if (!query) throw new Error('Choose a trip')
    const exact = active.filter(t => t.title.toLowerCase() === query)
    state.trips = exact.length ? exact : active.filter(t => t.title.toLowerCase().includes(query))
    if (state.trips.length !== 1) return state
  }
  if (!state.trips.length) return state
  const filter = {}
  if (state.trips.length === 1) filter.trip = state.trips[0].id
  if (input.mode === 'next') filter.kind = 'leg'
  // Do not even request booking codes or document references in scripts.
  const fields = ['trip','title','kind','status','start','end','zone','endZone','from','to']
  if (input.mode !== 'next') fields.push('source')
  for (let page = 0; page < 7; page++) {
    const batch = sdk.storage.query('items', {
      fields, filter, revision: state.revision, limit: 200, offset: 200 * page
    })
    if (batch.revision !== state.revision) throw new Error('Trip changed')
    state.items.push(...batch.items)
    if (state.items.length === batch.total) return state
    if (!batch.items.length) break
  }
  state.partial = true
  return state
}

function main(input, sdk) {
  const zh = /^zh(?:-|$)/i.test(sdk.context.locale)
  const lang = (en, cn) => zh ? cn : en
  const asOf = sdk.context.now
  const now = Date.parse(asOf)
  if (!Number.isFinite(now)) throw new Error('Clock unavailable')
  const snapshotData = snapshot(sdk, input)
  const {trips, revision} = snapshotData
  const base = {asOf, revision, partial: false, items: [], message: ''}
  const isNext = input.mode === 'next'
  const review = input.mode !== 'timeline' && !isNext
  if (snapshotData.partial) {
    return {...base, partial: true, message: lang('Too many records. Narrow the trip selection.', '记录过多，请缩小行程范围。')}
  }
  if (review && trips.length > 1) {
    return {...base, message: lang('Which trip?', '请选择行程。') + ' ' + trips.slice(0, 6).map(t => t.title).join(' · '), partial: true}
  }
  if (!trips.length) return {...base, message: lang('No matching active trips.', '没有符合条件的进行中行程。')}
  const names = new Map(trips.map(t => [t.id,t.title]))
  const rows = []
  for (const item of snapshotData.items) {
    if (!names.has(item.trip)) continue
    const timed = (item.kind === 'leg' || item.kind === 'booking') && item.start
    const at = timed ? Date.parse(item.start) : Infinity
    const until = timed ? Date.parse(item.end) : Infinity
    if (timed && !(Number.isFinite(at) && Number.isFinite(until) && at < until)) throw new Error('Check dates')
    rows.push({item, at, until, issues: []})
  }
  // Stays are civil date ranges, never a fabricated midnight in the host zone.
  rows.sort((a,b) => {
    if (a.at !== b.at) return a.at < b.at ? -1 : 1
    const first = a.item.start || '~', second = b.item.start || '~'
    return first === second ? 0 : first < second ? -1 : 1
  })
  if (isNext) {
    const next = rows.find(r => r.item.kind === 'leg' && r.item.status !== 'cancelled' && r.at >= now && Number.isFinite(r.at))
    if (!next) return {...base, message: lang('No upcoming legs.', '没有即将出发的交通段。')}
    const {from, to, start, zone} = next.item
    // The free-form title and notes may include confirmation numbers.
    return {...base, items: [{route: from + ' → ' + to, start, zone, minutes: Math.ceil((next.at - now) / 60000)}]}
  }

  const active = new Map(), previousLeg = new Map()
  let conflicts = 0, missing = 0
  for (const row of rows) {
    const {item, at, until, issues} = row
    if (item.status === 'cancelled') continue
    if (item.kind === 'booking' && !item.start) {
      missing++
      issues.push(lang('Missing date and time', '缺少日期和时间'))
    }
    if (item.kind === 'stay' && !item.to && !item.from) {
      missing++
      issues.push(lang('Missing address', '缺少住宿地址'))
    }
    const stay = item.kind === 'stay'
    if (!stay && !Number.isFinite(at)) continue
    const group = item.trip + (stay ? '-stay' : '-timed')
    const start = stay ? item.start : at
    const end = stay ? item.end : until
    const prior = active.get(group)
    if (prior && prior.end > start) {
      conflicts++
      issues.push(lang('Overlaps ', '时间重叠 · ') + prior.title)
    }
    if (!prior || prior.end < end) active.set(group, {end, title:item.title})
    if (item.kind !== 'leg') continue
    const leg = previousLeg.get(item.trip)
    if (leg && leg.until <= at) {
      const gap = Math.floor((at - leg.until) / 60000)
      issues.push(lang('Connection ', '换乘间隔 ') + gap + lang(' min', ' 分钟'))
      if (leg.item.to !== item.from) issues.push(lang('Check transfer location', '请核对换乘地点'))
    }
    previousLeg.set(item.trip, row)
  }
  const items = []
  const offset = input.offset || 0
  const max = review ? 8 : 200
  let used = 0
  for (const {item, at, until, issues} of rows.slice(offset, offset + max)) {
    const result = {
      trip: names.get(item.trip), kind: item.kind, title: item.title, status: item.status,
      route: [item.from,item.to].filter(Boolean).join(' → '),
      start: item.start, zone: item.zone, end: item.end, endZone: item.endZone,
      departure: Number.isFinite(at) ? new Date(at).toISOString() : '',
      arrival: Number.isFinite(until) ? new Date(until).toISOString() : '',
      source: item.source, advisory: issues.join(' · ')
    }
    const size = encodeURIComponent(JSON.stringify(result)).replace(/%[\dA-F]{2}/g,'x').length
    if (used + size > (review ? 6550 : 500000)) break
    used += size
    items.push(result)
  }
  const partial = offset > 0 || items.length + offset < rows.length
  const message = lang(conflicts + ' overlaps · ' + missing + ' details missing',
                       conflicts + ' 处重叠 · ' + missing + ' 项待补充') +
    (partial ? lang(' · Partial list', ' · 仅显示部分记录') : '')
  const result = {...base, items, conflicts, missing, partial, message, total: rows.length}
  if (items.length && offset + items.length < rows.length) result.next = offset + items.length
  return result
}
