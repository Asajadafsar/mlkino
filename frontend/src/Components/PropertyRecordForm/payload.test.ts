import {recordRequest, RECORD_UPLOAD_TIMEOUT} from './payload'

test('gives image uploads a bounded five-minute window while retaining the multipart contract', () => {
    const photos = Array.from({length: 12}, (_, id) => new File(['image'], `photo-${id}.jpg`, {type: 'image/jpeg'}))
    const params = recordRequest({contractType: 'فروش', images: ['https://mlkino.com/media/existing.webp', ...photos]})
    expect(params.timeout).toBe(RECORD_UPLOAD_TIMEOUT)
    expect(RECORD_UPLOAD_TIMEOUT).toBe(300000)
    expect(params.data).toBeInstanceOf(FormData)
    const data = params.data as FormData
    expect(data.getAll('images')).toEqual(photos)
    expect(JSON.parse(data.get('payload') as string).images).toEqual(['https://mlkino.com/media/existing.webp'])
})
test('keeps the normal timeout for records without new uploads', () => {
    expect(recordRequest({contractType: 'فروش', images: []})).toEqual({data: {contractType: 'فروش', images: []}})
})
