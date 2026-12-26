import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const main = runInNewContext(readFileSync(new URL('../component/connector/scripts/itinerary.js', import.meta.url),'utf8') + '\nmain')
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
