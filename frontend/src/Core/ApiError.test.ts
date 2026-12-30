import {apiErrorMessage} from './ApiError'

test('translates an HTML proxy upload rejection into an actionable message', () => {
    expect(apiErrorMessage({response: {status: 413, data: '<html>413 Request Entity Too Large</html>'}}, 'عملیات انجام نشد')).toContain('حجم فایل‌های ارسالی')
})
test.each(['ECONNABORTED', 'ETIMEDOUT'])('explains an upload timeout without encouraging a blind duplicate (%s)', code => {
    const message = apiErrorMessage(Object.assign(new Error('timeout'), {isAxiosError: true, code}), 'عملیات انجام نشد')
    expect(message).toContain('وضعیت ثبت را پیش از ارسال مجدد بررسی کنید')
})
test('retains backend field validation messages and hides internal server responses', () => {
    expect(apiErrorMessage({response: {status: 400, data: {images: ['تصویر آسیب دیده است.']}}}, 'خطا')).toBe('تصویر آسیب دیده است.')
    expect(apiErrorMessage({response: {status: 500, data: 'internal traceback'}}, 'خطای سرور')).toBe('خطای سرور')
})
