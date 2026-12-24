// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
import { afterEach, describe, expect, it } from 'vitest'

import { log } from '../log.js'
import {
  installStdioEpipeGuard,
  isIgnorableStdioError,
  safeWriteStdout,
} from '../stdioGuard.js'

function epipeError(): NodeJS.ErrnoException {
  return Object.assign(new Error('write EPIPE'), { code: 'EPIPE' })
}

function destroyedError(): NodeJS.ErrnoException {
  return Object.assign(new Error('Cannot call write after a stream was destroyed'), {
    code: 'ERR_STREAM_DESTROYED',
  })
}

describe('logger EPIPE resilience', () => {
  const orig = {
    log: console.log,
    warn: console.warn,
    error: console.error,
  }

  afterEach(() => {
    console.log = orig.log
    console.warn = orig.warn
    console.error = orig.error
  })

  it('treats EPIPE and ERR_STREAM_DESTROYED as ignorable stdio errors', () => {
    expect(isIgnorableStdioError(epipeError())).toBe(true)
    expect(isIgnorableStdioError(destroyedError())).toBe(true)
    expect(isIgnorableStdioError(Object.assign(new Error('nope'), { code: 'EACCES' }))).toBe(false)
    expect(isIgnorableStdioError(new Error('plain'))).toBe(false)
  })

  it('does not throw when console.warn raises EPIPE', () => {
    console.warn = () => {
      throw epipeError()
    }
    expect(() => log.warn('Cursor DB too large')).not.toThrow()
  })

  it('does not throw when console.log or console.error raise ERR_STREAM_DESTROYED', () => {
    console.log = () => {
      throw destroyedError()
    }
    console.error = () => {
      throw destroyedError()
    }
    expect(() => log.info('starting')).not.toThrow()
    expect(() => log.error('failed')).not.toThrow()
  })

  it('still surfaces unexpected console failures', () => {
    console.warn = () => {
      throw Object.assign(new Error('disk on fire'), { code: 'EIO' })
    }
    expect(() => log.warn('should surface')).toThrow(/disk on fire/)
  })

  it('swallows EPIPE emitted on stdout and stderr', () => {
    installStdioEpipeGuard()
    expect(() => process.stdout.emit('error', epipeError())).not.toThrow()
    expect(() => process.stderr.emit('error', destroyedError())).not.toThrow()
  })

  it('safeWriteStdout ignores a closed pipe', () => {
    const origWrite = process.stdout.write.bind(process.stdout)
    process.stdout.write = (() => {
      throw epipeError()
    }) as typeof process.stdout.write
    try {
      expect(() => safeWriteStdout('Pomnia 0.2.2')).not.toThrow()
    } finally {
      process.stdout.write = origWrite
    }
  })
})
