import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const read = path => JSON.parse(readFileSync(new URL('../component/'+path+'.json',import.meta.url)))
const plan = read('connectors/itinerary')
const view = read('views/itinerary')

test('collaboration can only use versioned local itinerary reads and one reviewed write', () => {
  for (const operation of ['items','trips','saveitem']) {
    const op = plan.operations.find(o=>o.id===operation)
    assert.equal(op.execution.adapter,'storage')
    assert.equal(op.execution.slot,'itinerary')
    assert.ok(op.availability.includes('view'))
    if (operation==='saveitem') {
      assert.equal(op.execution.action,'commit')
      assert.deepEqual(op.availability,['view'])
      assert.equal(op.input.properties.records.maxItems,1)
      for (const action of ['saveitem','edititem']) {
        const save=view.actions.find(a=>a.id===action && a.operation===operation)
        assert.equal(save.input.revision,'$data.items.revision')
        assert.equal(save.input.records.length,1)
        assert.equal(save.input.records[0].version, action==='edititem'?'$row.version':undefined)
      }
    } else {
      assert.equal(op.execution.action,'list')
      assert.equal(op.execution.collection,operation)
      assert.ok(view.dataSources.some(s=>s.id===operation && s.operation===operation))
    }
  }
})

test('travel does not acquire mailbox, mapping, weather or calendar service privileges', () => {
  const manifest=read('component')
  assert.deepEqual(manifest.views.find(v=>v.id==='itinerary').requires,['connector:itinerary'])
  for (const op of plan.operations) {
    assert.equal(op.connection,undefined)
    assert.ok(!op.effects.includes('outbound'))
    assert.ok(!op.execution.proposes)
    if (op.availability.includes('agent')) assert.deepEqual(op.effects,['read'])
  }
})
