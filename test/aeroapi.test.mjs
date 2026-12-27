import { test } from 'node:test'
import assert from 'node:assert/strict'
import connector from '../component/connectors/aeroapi.json' with { type: 'json' }

test('AeroAPI permits a single explicit, display-only host action', () => {
  assert.deepEqual(connector.connections, [{ id: 'aeroapi', origin: 'https://aeroapi.flightaware.com' }])
  assert.deepEqual(Object.keys(connector).sort(), ['connections', 'operations'])
  assert.equal(connector.operations.length, 1)
  const [read] = connector.operations
  assert.equal(read.id, 'status')
  assert.equal(read.connection, 'aeroapi')
  assert.deepEqual(read.availability, ['view'])
  assert.deepEqual(read.effects, ['read', 'outbound'])
  assert.deepEqual(read.execution, {
    adapter: 'host', version: 1, capability: 'service', action: 'read', profile: { id: 'aeroapi' }
  })
  assert.deepEqual(read.input.required, ['flight', 'airport', 'day', 'zone', 'time', 'acceptCharge'])
  assert.deepEqual(Object.keys(read.input.properties), read.input.required)
  assert.deepEqual(read.input.properties.acceptCharge.enum, [true])
  assert.equal(read.input.additionalProperties, false)
  assert.equal(read.output.additionalProperties, false)
  for (const key of ['summary', 'items']) {
    assert.equal(read.output.properties[key].maxItems, 1)
    assert.equal(read.output.properties[key].items.additionalProperties, false)
  }
})

test('AeroAPI never queries on open, form entry, widget or chat display', async () => {
  const {default: page} = await import('../component/views/aeroapi.json', {with: {type: 'json'}})
  const [op] = connector.operations
  assert.equal(page.presentationVersion, 4)
  assert.deepEqual(page.dataSources, [])
  assert.equal(page.chat, undefined)
  assert.equal(page.refresh, undefined)
  assert.equal(page.actions.length, 1)
  assert.equal(page.actions[0].operation, op.id)
  assert.equal(page.state.acceptCharge, false)
  assert.deepEqual(page.actions[0].input, Object.fromEntries(op.input.required.map(k => [k, '$state.' + k])))
  const controls = page.layout.flatMap(c => [c, ...c.children ?? []])
  const triggers = controls.filter(c => c.action && c.type !== 'result')
  assert.deepEqual(triggers.map(c => [c.type, c.action, c.visibleWhen]), [['button', 'status', 'acceptCharge']])
  assert.deepEqual(controls.filter(c => c.id).map(c => c.id), op.input.required)
  const results = controls.filter(c => c.type === 'result')
  assert.deepEqual(results.map(r => r.itemsKey), ['summary', 'items'])
  for (const result of results) {
    assert.equal(result.action, page.actions[0].id)
    assert.deepEqual(result.fields, Object.keys(op.output.properties[result.itemsKey].items.properties))
    assert.deepEqual(result.fields, Object.keys(result.columns))
    for (const key of result.fields.filter(k => /(?:Out|In)$/.test(k))) {
      assert.equal(result.columns[key].timeZone, 'UTC')
    }
  }
})
