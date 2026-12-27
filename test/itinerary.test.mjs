import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const main = runInNewContext(readFileSync(new URL('../component/connectors/scripts/itinerary.js', import.meta.url),'utf8') + '\nmain')
const trips = [{id:'t',title:'Tokyo · 东京',archived:false}, {id:'a',title:'Tokyo old',archived:true}]
const outward = {trip:'t',title:'Outbound',kind:'leg',status:'confirmed',from:'SFO',to:'HND',
  start:'2027-01-01T11:00:00-08:00',end:'2027-01-02T16:00:00+09:00',zone:'America/Los_Angeles',endZone:'Asia/Tokyo',source:'Manual',code:'PRIVATE'}
const home = {...outward,title:'Home',from:'HND',to:'SFO',zone:outward.endZone,endZone:outward.zone,
  start:'2027-01-08T17:45:00+09:00',end:'2027-01-08T10:00:00-08:00'}
const rail = {...outward,title:'Rail',from:'HND',to:'Tokyo',start:'2027-01-02T16:35:00+09:00',
  end:'2027-01-02T17:00:00+09:00',zone:'Asia/Tokyo'}
function run(items,input={query:'Tokyo'},options={}) {
  const sdk = {context:{now:'2027-01-01T18:50:00Z',locale:options.locale || 'en'},storage:{
    query(name,args) {
      assert(!args.fields.includes('file') && !args.fields.includes('code'))
      if (name==='trips') return {revision:2,items:options.trips||trips,total:(options.trips||trips).length}
      assert.equal(name,'items')
      assert.equal(args.revision,2)
      const filtered=items.filter(row => Object.entries(args.filter).every(([k,v]) => row[k]===v))
      return {revision:options.stale?3:2,total:filtered.length,items:filtered.slice(args.offset,args.offset+args.limit)}
    }
  }}
  return JSON.parse(JSON.stringify(main(input,sdk)))
}
test('Tokyo round trip uses actual instants and civil stays, reports overlap and missing details', () => {
  const stay={...outward,kind:'stay',title:'Hotel',start:'2027-01-02',end:'2027-01-08',zone:'',endZone:''}
  const result=run([home,rail,stay,outward,{...rail,title:'Bus'}, {...stay,kind:'booking',start:'',end:''}])
  assert.deepEqual(result.items.map(i=>i.title),['Outbound','Rail','Bus','Home','Hotel','Hotel'])
  assert.match(result.items[1].advisory,/35 min/)
  assert.equal(result.conflicts,1)
  assert.equal(result.missing,1)
  assert.equal(result.items[3].arrival,'2027-01-08T18:00:00.000Z')
  assert.equal(result.items[4].departure,'')
  assert.equal(result.items[4].start,stay.start)
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE/)
})
test('cancelled, archived and rescheduled legs do not leak into the next departure', () => {
  const result=run([home,{...outward,status:'cancelled'}, {...outward,trip:'a'}, {...rail,title:'PRIVATE'}],{mode:'next'})
  assert.equal(result.items[0].route,'HND → Tokyo')
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE|title|code|file/)
  assert.equal(run([outward],{mode:'next'}).items[0].minutes,10)
  assert.equal(run([],{mode:'next'}).items.length,0)
})
test('enforces one revision, disambiguates trips and detects nested overlaps', () => {
  assert.throws(()=>run([rail],{query:'Tokyo'},{stale:true}))
  const ambiguous=run([rail],{query:'Tokyo'},{trips:[...trips,{id:'tok',title:'Tokyo next'}],locale:'zh-Hans'})
  assert.equal(ambiguous.items.length,0)
  assert.match(ambiguous.message,/请选择/)
  assert.equal(run([{...outward,end:home.end},rail,home]).conflicts,2)
})
test('bounded results do not claim a partial scan is complete', () => {
  const many=Array(1401).fill(outward)
  const incomplete=run(many,{mode:'next'})
  assert.equal(incomplete.partial,true)
  assert.equal(incomplete.items.length,0)
  const page=run(many.slice(0,210))
  assert.equal(page.total,210)
  assert(page.partial && page.next && Buffer.byteLength(JSON.stringify(page))<8192)
  const later=run(many.slice(0,210),{query:'Tokyo',offset:page.next})
  assert.equal(later.conflicts,209)
})

import page from '../component/views/itinerary.json' with {type:'json'}
import widget from '../component/widgets/departure.json' with {type:'json'}
import local from '../component/connectors/itinerary.json' with {type:'json'}
import {spawnSync} from 'node:child_process'

test('native writes use the observed dataset and row version, no model or automatic mutations', () => {
  assert.equal(widget.target,'itinerary')
  assert.deepEqual(widget.dataSources.map(r=>r.operation),['next'])
  assert.equal(widget.actions,undefined)
  assert.deepEqual(page.chat,[{mode:'entry'}])
  assert.deepEqual(local.operations.filter(op=>op.availability.includes('agent')).map(op=>op.id),['review'])
  for (const op of local.operations) {
    assert(!op.effects.includes('outbound'))
    assert(!op.availability.includes('automation'))
    if (!op.effects.includes('read')) assert.deepEqual(op.availability,['view'])
  }
  for (const {id,input} of page.actions) {
    assert.equal(input.revision, id.endsWith('trip') ? '$data.trips.revision' : '$data.items.revision')
    const row = input.records?.[0] || input
    if (id.startsWith('save')) {
      assert.equal(row.id,'$new.id')
      assert.equal(row.version,undefined)
    } else {
      assert.equal(row.id,'$row.id')
      assert.equal(row.version,'$row.version')
    }
    if (id==='edititem') {
      assert.equal(row.kind,'$row.kind')
      assert.equal(row.trip,'$row.trip')
    }
  }
})

test('static translated pages share usable labels and keep sensitive fields out of the dashboard', () => {
  const load=locale=>JSON.parse(readFileSync(new URL('../component/locales/'+locale+'.json',import.meta.url),'utf8'))
  const en=load('en'), zh=load('zh-Hans')
  assert.deepEqual(Object.keys(en).sort(),Object.keys(zh).sort())
  for (const match of JSON.stringify([page,widget]).matchAll(/@l10n:([\w.-]+)/g)) {
    assert(en[match[1]] && zh[match[1]])
  }
  assert.doesNotMatch(JSON.stringify(widget.layout.flatMap(control=>control.fields)),/"(code|file|source|booking|idNumber)"/)
  assert(!page.layout.some(r=>r.reference))
})

test('three departure sizes preview the same synthetic leg and countdown in both languages', () => {
  const {version, variants, sample} = widget.widgetPresentation
  assert.equal(widget.size, 'medium')
  assert.equal(version, 1)
  assert.deepEqual(variants, {small:{maxRows:1}, medium:{maxRows:3}, large:{maxRows:6}})
  const {next} = JSON.parse(readFileSync(new URL('./fixtures/preview.json', import.meta.url)))
  const [leg] = next.items
  const clock = iso => new Intl.DateTimeFormat('en-GB', {
    timeZone:leg.zone, hour:'2-digit', minute:'2-digit'
  }).format(new Date(iso))
  for (const locale of ['en','zh-Hans']) {
    const translations = JSON.parse(readFileSync(new URL('../component/locales/'+locale+'.json', import.meta.url)))
    const localize = key => translations[key.slice('@l10n:'.length)]
    const rows = sample.rows.map(row => [localize(row.title), localize(row.value)])
    const en = locale === 'en'
    assert.deepEqual(rows[0], en ? [leg.route, 'In '+leg.minutes+' min'] : ['东京 → 京都', '还有 '+leg.minutes+' 分钟'])
    const zone = en ? ' JST' : ' 日本时间'
    assert.deepEqual(rows.slice(1), [
      [en ? 'Departs' : '出发时间', clock(leg.start)+zone],
      [translations['travel.asOf'], clock(next.asOf)+zone]
    ])
  }
})

// Run the installed workspace runner explicitly in a disposable local test.
// The portable Node suite never relies on a host binary bundled with the package.
if (process.env.AIDES_COMPONENT_RUNNER) {
  test('QuickJS projection and broker reads match the Node fixtures',()=>{
    const source=readFileSync(new URL('../component/connectors/scripts/itinerary.js',import.meta.url),'utf8')
    for(const input of [{mode:'timeline'},{mode:'next'},{query:'Tokyo'}]) {
      const context={now:'2027-01-01T18:50:00Z',locale:'en'}
      const items=[home,outward,rail]
      const stdin=[{source,input,context},{items:trips,revision:2,total:2},{items,revision:2,total:items.length}]
      const result=spawnSync(process.env.AIDES_COMPONENT_RUNNER,[],{
        input:stdin.map(x=>JSON.stringify(x)).join('\n')+'\n',encoding:'utf8',timeout:5000
      })
      assert.equal(result.status,0,result.stderr)
      const lines=result.stdout.trim().split('\n')
      assert.equal(lines.length,3)
      assert.deepEqual(lines.slice(0,2).map(line=>JSON.parse(line.slice(1)).id),['trips','items'])
      assert.equal(lines[2][0],'=')
      assert.deepEqual(JSON.parse(lines[2].slice(1)),run(items,input))
    }
  })
}

test('selected trip narrows the timeline, cancellations remove overlap alerts, overnight stays stay distinct', () => {
  const another={id:'second',title:'Second trip',archived:false}
  const stay={...outward,kind:'stay',title:'Hotel',start:'2027-01-02',end:'2027-01-08',zone:'',endZone:''}
  const result=run([stay,{...stay,start:'2027-01-07'},outward,{...outward,status:'cancelled'}, {...outward,trip:another.id}],
    {mode:'timeline',trip:'t'},{trips:[...trips,another],locale:'zh-Hans'})
  assert.equal(result.total,4)
  assert.equal(result.conflicts,1)
  assert.match(result.message,/重叠/)
  assert.match(result.items.at(-1).advisory,/时间重叠/)
})
