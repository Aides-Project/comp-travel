import {test} from 'node:test'
import assert from 'node:assert/strict'
import gtfs from '../component/connector/gtfs.json' with {type:'json'}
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
