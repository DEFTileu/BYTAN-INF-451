import { describe, expect, it } from 'vitest'

import { frame, stepAt, stepEnd } from './storySteps'

describe('story playback', () => {
  const step = stepAt(2)
  const question = step.you ?? ''
  const reply = step.bytan ?? ''

  it('types the question, then thinks, then answers, and only then is done', () => {
    expect(frame(step, 0)).toMatchObject({ typed: 0, thinking: false, words: 0, done: false })

    const asked = question.length
    expect(asked).toBeGreaterThan(0)
    expect(frame(step, asked - 1)).toMatchObject({ typed: asked - 1, thinking: false })
    expect(frame(step, asked)).toMatchObject({ typed: asked, thinking: true, words: 0 })

    const end = stepEnd(step)
    expect(frame(step, end - 1)).toMatchObject({ answered: true, done: false })
    expect(frame(step, end)).toMatchObject({ answered: true, done: true })
    expect(frame(step, end).words).toBe(reply.split(' ').length)
  })

  it('finishes a step without a chat after a short hold', () => {
    const plain = stepAt(1)
    expect(frame(plain, 0).done).toBe(false)
    expect(frame(plain, stepEnd(plain))).toMatchObject({ typed: 0, thinking: false, done: true })
  })
})
