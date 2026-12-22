import test from 'node:test'
import assert from 'node:assert/strict'
import { currentTerm, termOptions } from '../src/courses/terms.ts'

test('the school calendar changes on March 1 and September 1, not on January 1', () => {
  assert.equal(currentTerm(new Date(2023, 11, 31)), '2023 秋')
  assert.equal(currentTerm(new Date(2024, 0, 1)), '2023 秋')
  assert.equal(currentTerm(new Date(2024, 1, 29)), '2023 秋')
  assert.equal(currentTerm(new Date(2024, 2, 1)), '2024 春')
  assert.equal(currentTerm(new Date(2024, 7, 31)), '2024 春')
  assert.equal(currentTerm(new Date(2024, 8, 1)), '2024 秋')
})

test('term options cover five previous years, this year and next year in descending order', () => {
  const choices = termOptions(new Date(2026, 0, 1))
  assert.equal(new Set(choices).size, 14)
  assert.deepEqual(choices.slice(0, 6), ['2027 秋', '2027 春', '2026 秋', '2026 春', '2025 秋', '2025 春'])
  assert.deepEqual(choices.slice(-2), ['2021 秋', '2021 春'])
})
