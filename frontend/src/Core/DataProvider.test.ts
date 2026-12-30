import {DataProvider} from './DataProvider'
import {query} from './Request'

jest.mock('./Request', () => ({query: jest.fn().mockResolvedValue({data: {id: 1}})}))
test('create and edit both forward the upload timeout to the actual HTTP request', async () => {
    const data = new FormData()
    data.append('images', new File(['image'], 'photo.jpg', {type: 'image/jpeg'}))
    await DataProvider.post('files/', {data, timeout: 300000})
    await DataProvider.patch('files/1/', {data, timeout: 300000})
    expect(query).toHaveBeenNthCalledWith(1, expect.objectContaining({method: 'POST', data, timeout: 300000}))
    expect(query).toHaveBeenNthCalledWith(2, expect.objectContaining({method: 'PATCH', data, timeout: 300000}))
})
