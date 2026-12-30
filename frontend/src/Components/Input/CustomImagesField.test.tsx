import '@testing-library/jest-dom'
import {useState} from 'react'
import {fireEvent, render, screen} from '@testing-library/react'
import {CustomImagesField} from './CustomImagesField'

function image(bytes: number) {
    const file = new File(['image'], 'photo.jpg', {type: 'image/jpeg'})
    Object.defineProperty(file, 'size', {value: bytes})
    return file
}
function Form({initial = []}: {initial?: (File | string)[]}) {
    const [data, setData] = useState({images: initial})
    return <><CustomImagesField name="images" images={data.images} label="تصاویر" setData={setData}/><output>{data.images.length} تصویر انتخاب‌شده</output></>
}
function select(container: HTMLElement, files: File[]) {
    fireEvent.change(container.querySelector('input[type="file"]')!, {target: {files}})
}
beforeEach(() => {
    URL.createObjectURL = jest.fn(() => 'blob:preview')
    URL.revokeObjectURL = jest.fn()
})
test('accepts twelve normal images, including an already saved image', () => {
    const {container} = render(<Form initial={['https://mlkino.com/media/existing.webp']}/>)
    select(container, Array.from({length: 11}, () => image(1024 * 1024)))
    expect(screen.getByText('12 تصویر انتخاب‌شده')).toBeVisible()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})
test('blocks twelve large images before creating a request that exceeds the server limit', () => {
    const {container} = render(<Form/>)
    select(container, Array.from({length: 12}, () => image(4500000)))
    expect(screen.getByRole('alert')).toHaveTextContent('حجم مجموع تصاویر جدید باید حداکثر ۴۰ مگابایت باشد.')
    expect(screen.getByText('0 تصویر انتخاب‌شده')).toBeVisible()
})
test('counts newly selected images across selections but not existing remote image bytes', () => {
    const {container} = render(<Form initial={['https://mlkino.com/media/existing.webp', ...Array.from({length: 7}, () => image(5 * 1024 * 1024))]}/>)
    select(container, [image(5 * 1024 * 1024)])
    expect(screen.getByText('9 تصویر انتخاب‌شده')).toBeVisible()
    select(container, [image(1)])
    expect(screen.getByRole('alert')).toHaveTextContent('۴۰ مگابایت')
    expect(screen.getByText('9 تصویر انتخاب‌شده')).toBeVisible()
})
test.each([[16, 1], [1, 5 * 1024 * 1024 + 1]])('rejects invalid count or per-image size (%s images)', (count, size) => {
    const {container} = render(<Form/>)
    select(container, Array.from({length: count}, () => image(size)))
    expect(screen.getByRole('alert')).toHaveTextContent('حداکثر ۱۵ تصویر')
    expect(screen.getByText('0 تصویر انتخاب‌شده')).toBeVisible()
})
