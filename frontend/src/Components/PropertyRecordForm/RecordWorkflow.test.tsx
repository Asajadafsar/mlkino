import '@testing-library/jest-dom'
import {useState} from 'react'
import {act, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {MemoryRouter, useLocation} from 'react-router-dom'
import {CurrentUserContext} from '../../Core/CurrentUser'
import {DataProvider} from '../../Core/DataProvider'
import api from '../../Core/Request'
import {SETTINGS_DEFAULTS} from '../../Pages/Settings/defaults'
import {usePanelSettings} from '../../Core/PanelSettingsContext'
import {RecordFormPage} from './RecordFormPage'
import {OwnersRequestCreate} from '../../Pages/OwnersRequest/Create/OwnersRequestCreate'
import type {PropertyType} from './types'

jest.mock('react-redux', () => ({...jest.requireActual('react-redux'), useDispatch: () => jest.fn()}))
jest.mock('../../Core/DataProvider', () => ({DataProvider: {post: jest.fn(), patch: jest.fn()}}))
jest.mock('../../Core/Request', () => ({__esModule: true, default: {get: jest.fn(), post: jest.fn(), patch: jest.fn()}}))
jest.mock('../../Core/PanelSettingsContext', () => ({usePanelSettings: jest.fn()}))
jest.mock('../Location/OfficeMap', () => ({OfficeMap: () => <div>نقشه ملک</div>}))
const base = {id: 37, contractType: 'فروش', propertyType: 'آپارتمان', province: 'قم', county: 'قم', city: 'قم', area: 90,
    totalPrice: 9000000, ownerName: 'مالک نمونه', ownerPhone: '09120000000', address: 'نشانی نمونه', description: 'توضیحات قبلی', images: [], amenities: []} as unknown as PropertyType
function Location() {return <output data-testid="location">{useLocation().pathname}</output>}
function Form({mode, edit = false, images = [], role = 'agency', overrides = {}}: {mode: 'file' | 'request'; edit?: boolean; images?: (string | File)[]; role?: string; overrides?: Partial<PropertyType>}) {
    const [initial] = useState<PropertyType>({...base, images, district: mode === 'request' ? [] : '', neighborhood: mode === 'request' ? [] : '', ...overrides})
    const [property, setProperty] = useState<PropertyType>(initial)
    return <MemoryRouter initialEntries={['/' + (mode === 'file' ? 'files' : 'requests') + (edit ? '/37' : '/create')]}>
        <CurrentUserContext.Provider value={{user: {role} as any, setUser: jest.fn()}}>
            <RecordFormPage mode={mode} property={property} setProperty={setProperty} initialData={edit ? initial : undefined}/><Location/>
        </CurrentUserContext.Provider>
    </MemoryRouter>
}
const jump = (label: string) => fireEvent.click(screen.getByRole('button', {name: new RegExp('^مرحله \\d+: ' + label + '$')}))
beforeEach(() => {
    jest.clearAllMocks()
    ;(usePanelSettings as jest.Mock).mockReturnValue({settings: SETTINGS_DEFAULTS})
    ;(api.get as jest.Mock).mockResolvedValue({data: {data: {results: [{id: 1, name: 'قم'}]}}})
    ;(DataProvider.post as jest.Mock).mockResolvedValue({data: {id: 38}, message: 'ثبت شد'})
    ;(DataProvider.patch as jest.Mock).mockResolvedValue({data: {id: 37}, message: 'ذخیره شد'})
    URL.createObjectURL = jest.fn(() => 'blob:record-preview')
    URL.revokeObjectURL = jest.fn()
})

test.each(['file', 'request'] as const)('creates a %s only from final review, keeps the edited value and uses the original endpoint', async mode => {
    render(<Form mode={mode}/>)
    expect(screen.queryByRole('tab')).toBeNull()
    expect(DataProvider.post).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', {name: 'مرحلهٔ بعد'}))
    expect(DataProvider.post).not.toHaveBeenCalled()
    jump(mode === 'file' ? 'تصاویر و توضیحات' : 'توضیحات')
    fireEvent.change(screen.getByRole('textbox', {name: 'توضیحات', exact: true}), {target: {value: 'توضیحات جدید'}})
    jump('مرور و ثبت')
    expect(screen.getByText('توضیحات جدید')).toBeVisible()
    fireEvent.click(screen.getByRole('button', {name: mode === 'file' ? 'ثبت فایل' : 'ثبت درخواست', exact: true}))
    await waitFor(() => expect(DataProvider.post).toHaveBeenCalledWith(mode === 'file' ? 'files/' : 'requests/', {data: expect.objectContaining({description: 'توضیحات جدید', contractType: 'فروش'})}))
    expect((DataProvider.post as jest.Mock).mock.calls[0][1].data.id).toBeUndefined()
    await waitFor(()=>expect(screen.getByTestId('location')).toHaveTextContent(mode === 'file' ? '/files' : '/requests'))
})

test.each(['file', 'request'] as const)('edits a %s with PATCH, preserves saved fields, and disables an unchanged submission', async mode => {
    render(<Form mode={mode} edit/>)
    jump('مرور و ثبت')
    expect(screen.getByRole('button', {name: 'ذخیره تغییرات', exact: true})).toBeDisabled()
    jump(mode === 'file' ? 'تصاویر و توضیحات' : 'توضیحات')
    expect(screen.getByRole('textbox', {name: 'توضیحات', exact: true})).toHaveValue('توضیحات قبلی')
    fireEvent.change(screen.getByRole('textbox', {name: 'توضیحات', exact: true}), {target: {value: 'ویرایش پرونده'}})
    jump('مرور و ثبت')
    fireEvent.click(screen.getByRole('button', {name: 'ذخیره تغییرات', exact: true}))
    await waitFor(() => expect(DataProvider.patch).toHaveBeenCalledWith(`${mode === 'file' ? 'files' : 'requests'}/37/`, {data: expect.objectContaining({description: 'ویرایش پرونده', ownerName: base.ownerName})}))
    expect(DataProvider.post).not.toHaveBeenCalled()
    await waitFor(()=>expect(screen.getByTestId('location')).toHaveTextContent(mode === 'file' ? '/files' : '/requests'))
})

test.each([false,true])('a rejected save returns to the relevant step and permits retry (wrapped response: %s)', async wrapped => {
    let reject!: (reason: unknown) => void
    ;(DataProvider.post as jest.Mock).mockReturnValueOnce(new Promise((_, no) => {reject = no}))
    render(<Form mode="file"/>)
    jump('مرور و ثبت')
    const save = screen.getByRole('button', {name: 'ثبت فایل', exact: true})
    fireEvent.click(save); fireEvent.click(save)
    expect(DataProvider.post).toHaveBeenCalledTimes(1)
    await act(async () => reject({response: {status: 400, data: wrapped?{data:{ownerPhone:['شماره موبایل معتبر وارد کنید.']}}:{ownerPhone:['شماره موبایل معتبر وارد کنید.']}}}))
    expect(await screen.findByRole('heading', {name: 'اطلاعات مالک', level: 2})).toBeVisible()
    expect(screen.getByRole('textbox', {name: 'شماره موبایل (الزامی)'})).toHaveValue(base.ownerPhone)
    fireEvent.change(screen.getByRole('textbox', {name: 'شماره موبایل (الزامی)'}), {target: {value: '۰۹۱۲۳۴۵۶۷۸۹'}})
    jump('مرور و ثبت')
    fireEvent.click(screen.getByRole('button', {name: 'ثبت فایل', exact: true}))
    await waitFor(() => expect(DataProvider.post).toHaveBeenCalledTimes(2))
    expect((DataProvider.post as jest.Mock).mock.calls[1][1].data.ownerPhone).toBe('09123456789')
})

test('mixed saved and newly selected images survive review and use the existing multipart payload', async () => {
    const image = new File(['preview'], 'new-image.png', {type: 'image/png'})
    render(<Form mode="file" images={['/media/existing.webp', image]}/>)
    jump('تصاویر و توضیحات'); jump('مشخصات و موقعیت'); jump('مرور و ثبت')
    expect(screen.getByRole('img', {name: 'تصویر ملک 1'})).toHaveAttribute('src', '/media/existing.webp')
    fireEvent.click(screen.getByRole('button', {name: 'ثبت فایل', exact: true}))
    await waitFor(() => expect(DataProvider.post).toHaveBeenCalled())
    const payload = (DataProvider.post as jest.Mock).mock.calls[0][1].data as FormData
    expect(payload).toBeInstanceOf(FormData)
    expect(JSON.parse(payload.get('payload') as string).images).toEqual(['/media/existing.webp'])
    expect(payload.getAll('images')).toEqual([image])
})

test('ordinary request creation keeps the pending-review publication state', async () => {
    render(<Form mode="request" role="user"/>)
    jump('مرور و ثبت')
    fireEvent.click(screen.getByRole('button', {name: 'ارسال برای بررسی', exact: true}))
    await waitFor(() => expect(DataProvider.post).toHaveBeenCalledWith('requests/', {data: expect.objectContaining({publicationStatus: 'pending'})}))
})

function OwnerForm() {
    const [property,setProperty] = useState<any>({...base, ownerName:undefined, ownerPhone:undefined})
    return <MemoryRouter><CurrentUserContext.Provider value={{user:{role:'user',first_name:'مالک',last_name:'تست',phone:'09120000009'} as any,setUser:jest.fn()}}>
        <OwnersRequestCreate data={property} setData={setProperty}/><Location/>
    </CurrentUserContext.Provider></MemoryRouter>
}
test('owner can save a draft and submit the same record using profile contact details', async () => {
    ;(api.post as jest.Mock).mockResolvedValue({data:{data:{id:51}}})
    ;(api.patch as jest.Mock).mockResolvedValue({data:{data:{id:51}}})
    render(<OwnerForm/>)
    fireEvent.click(screen.getByRole('button',{name:'ذخیره پیش‌نویس',exact:true}))
    await waitFor(()=>expect(api.post).toHaveBeenCalledWith('workflows/owner-submissions/',expect.objectContaining({publicationStatus:'draft',ownerName:'مالک تست',ownerPhone:'09120000009'})))
    await screen.findByText('پیش‌نویس روی حساب شما ذخیره شد.')
    jump('مرور و ثبت')
    fireEvent.click(screen.getByRole('button',{name:'ارسال برای بررسی',exact:true}))
    await waitFor(()=>expect(api.patch).toHaveBeenCalledWith('files/51/',expect.objectContaining({publicationStatus:'pending',ownerPhone:'09120000009'})))
    await waitFor(()=>expect(screen.getByTestId('location')).toHaveTextContent('/files'))
})


test('review calculates valid per-floor totals and preserves zero and false custom values', async()=>{
 const zero={id:'field_0000000000000041',label:'مقدار صفر',type:'integer',section:'technical',options:[],hint:'',unit:''}
 const flag={id:'field_0000000000000042',label:'تأیید مدرک',type:'boolean',section:'technical',options:[],hint:'',unit:''}
 ;(usePanelSettings as jest.Mock).mockReturnValue({settings:{...SETTINGS_DEFAULTS,recordForms:{config:{file:{'*':{fields:[zero,flag]}}}}}})
 render(<Form mode="file" overrides={{propertyType:'ساختمان یکجا',area:100,totalFloor:2,totalPrice:0,technical:{priceMode:'floor',floorPrices:[500,700]},technicalCustomInput:{'ساختمان یکجا':{[zero.id]:0,[flag.id]:false}}}}/>)
 jump('مرور و ثبت')
 expect(screen.getByText((1200).toLocaleString('fa-IR'))).toBeVisible()
 expect(screen.getByText('۰')).toBeVisible()
 expect(screen.getByText('خیر')).toBeVisible()
})
