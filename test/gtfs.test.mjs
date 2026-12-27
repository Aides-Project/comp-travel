import {test} from 'node:test'
import assert from 'node:assert/strict'
import gtfs from '../component/connectors/gtfs.json' with {type:'json'}
import view from '../component/views/gtfs.json' with {type:'json'}

test('GTFS is a manual display-only action with a host-selected route', () => {
  assert.equal(gtfs.connections, undefined)
  assert.deepEqual(gtfs.resources, [{id:'selection',type:'resource'}])
  assert.equal(gtfs.operations.length, 1)
  const [op] = gtfs.operations
  assert.deepEqual(op.execution, {adapter:'host',version:1,capability:'service',action:'read',profile:{id:'gtfs'}})
  assert.deepEqual(op.availability, ['view'])
  assert.deepEqual(op.effects, ['read','outbound'])
  assert.deepEqual(op.resources, ['selection'])
  assert.deepEqual(Object.keys(op.input.properties), ['resource','stop','serviceDay','from'])
  assert.equal(op.input.additionalProperties, false)
  assert.deepEqual(view.dataSources, [])
  assert.equal(view.actions.length, 1)
  assert.equal(view.actions[0].operation, op.id)
  assert.deepEqual(view.actions[0].input, {stop:'$state.stop',serviceDay:'$state.serviceDay',from:'$state.from'})
  for (const card of view.layout.filter(x => x.type === 'result')) {
    const type = op.output.properties[card.itemsKey].items
    assert.deepEqual(card.fields.toSorted(), Object.keys(type.properties).toSorted())
    assert.deepEqual(Object.keys(card.columns).toSorted(), card.fields.toSorted())
  }
})

import {spawnSync} from 'node:child_process'
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

test('Offline schedule review covers calendar exceptions, loops and post-midnight boarding', t => {
  const dir = mkdtempSync(join(tmpdir(),'travel-gtfs-'))
  t.after(() => rmSync(dir,{recursive:true}))
  const table = (name, text) => writeFileSync(join(dir,name+'.txt'),text)
  table('feed_info','feed_version,feed_start_date,feed_end_date\nfake-v1,20270201,20270228')
  table('agency','agency_id,agency_timezone\n1,America/New_York')
  table('routes','route_id,agency_id,route_type\nR,1,3')
  table('stops','stop_id,stop_name,parent_station\nS,"Example, plaza",P\nA,First,\nB,Last,')
  table('trips','route_id,trip_id,service_id,direction_id,trip_headsign\nR,Old,weekday,0,Old end\nR,T,special,0,Example end')
  table('calendar','service_id,start_date,end_date,monday,tuesday\nweekday,20270201,20270228,1,0')
  table('calendar_dates','service_id,date,exception_type\nweekday,20270201,2\nspecial,20270201,1')
  const times='trip_id,stop_sequence,stop_id,departure_time,pickup_type\nT,1,A,24:00:00,\nT,2,S,25:00:00,\nT,3,S,25:05:00,1\nT,4,B,25:10:00,'
  table('stop_times', times)
  const run = (day='20270201') => spawnSync('python3', [fileURLToPath(new URL('../scripts/gtfs-slice.py',import.meta.url)),dir,'R','S',day], {encoding:'utf8'})
  const result = run()
  assert.equal(result.status,0,result.stderr)
  const slice = JSON.parse(result.stdout)
  assert.equal(slice.name,'Example, plaza')
  assert.equal(slice.station,'P')
  assert.deepEqual(slice.trips,[{id:'T',direction:0,destination:'Example end',start:'24:00:00',sequence:2,seconds:90000,repeats:true}])
  assert.deepEqual(JSON.parse(run('20270202').stdout).trips,[])
  assert.notEqual(run('20270229').status,0)
  assert.notEqual(run('20270301').status,0)
  table('stop_times',times+'\nT,2,S,25:03:00,')
  assert.notEqual(run().status,0)
  table('stop_times',times)
  table('frequencies','trip_id\nT')
  assert.notEqual(run().status,0)
})
