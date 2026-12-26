import { test } from 'node:test'
import assert from 'node:assert/strict'
import connector from '../component/connector/aeroapi.json' with { type: 'json' }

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
