import { AxiosError, AxiosHeaders } from 'axios'
import { cleanParams, errorMessage, fieldErrors } from '@/services/api'

const err = (status: number, data?: unknown) => {
  const e = new AxiosError('fail')
  e.response = { status, data, statusText: '', headers: {}, config: { headers: new AxiosHeaders() } }
  return e
}

describe('API error helpers', () => {
  it('uses the backend error envelope message', () => {
    expect(errorMessage(err(400, { message: 'Phone: Duplicate', code: 'invalid', errors: {} }))).toBe('Phone: Duplicate')
  })
  it('maps field errors to the first message', () => {
    expect(fieldErrors(err(400, { message: 'x', errors: { phone: ['Duplicate', 'other'], email: 'Bad' } }))).toEqual({ phone: 'Duplicate', email: 'Bad' })
  })
  it('explains network failures and permissions', () => {
    expect(errorMessage(new AxiosError('Network Error'))).toMatch(/reach the server/)
    expect(errorMessage(err(403, {}))).toMatch(/permission/)
  })
  it('drops empty query params', () => {
    expect(cleanParams({ a: '', b: null, c: 'all', d: 0, e: 'x' })).toEqual({ d: 0, e: 'x' })
  })
})
