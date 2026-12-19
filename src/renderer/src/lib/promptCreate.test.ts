import { describe, expect, it } from 'vitest'

import { promptCreateView } from './promptCreate'

/**
 * Mini Prompts used to treat every write as a successful create. A conflict,
 * and a write that did not create, must offer the existing prompt instead.
 */

describe('Mini Prompts create', () => {
  it('offers the existing prompt when the server reports a conflict', () => {
    expect(
      promptCreateView('kept', { error: 'conflict', detail: 'already exists: kept' }),
    ).toEqual({ kind: 'exists', name: 'kept' })
  })

  it('does not announce a create when the response did not create', () => {
    expect(promptCreateView('kept', { name: 'kept', created: false })).toEqual({
      kind: 'exists',
      name: 'kept',
    })
  })

  it('announces a create only when the server created the file', () => {
    expect(promptCreateView('nowy', { name: 'nowy', created: true })).toEqual({ kind: 'created' })
  })

  it('passes any other failure through for the toast', () => {
    expect(promptCreateView('nowy', { error: 'unauthorized', detail: 'refused' })).toEqual({
      kind: 'error',
      error: 'unauthorized',
      detail: 'refused',
    })
  })
})
