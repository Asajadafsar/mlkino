import '@testing-library/jest-dom'
import {act, fireEvent, render, screen, waitFor, within} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import Divarkoob from './Divarkoob'
import api from '../../Core/Request'
import {CurrentUserContext} from '../../Core/CurrentUser'

jest.mock('../../Core/Request',()=>({__esModule:true,default:{get:jest.fn(),post:jest.fn(),patch:jest.fn(),delete:jest.fn()}}))
const row = {id: 1,record_id: 7,kind:'file',status:'draft',photos:[],facts:{city:'قم',propertyType:'آپارتمان',contractType:'فروش',area:110,amenities:['پارکینگ']},draft:{title:'فروش آپارتمان قم',description:'توضیحات واقعی',tone:'professional',images:[],fields:{},chat_enabled:true,hide_phone:false}}
beforeEach(()=>{
    jest.clearAllMocks()
    ;(api.get as jest.Mock).mockImplementation(async path=>({data:path==='advertisements/'?{configured:true,connected:true,ai_allowed:true,ai_configured:false,results:[row]}:
        path.includes('assets/catalog')?{categories:[{slug:'apartment-sell',display:'فروش آپارتمان'}],cities:[{slug:'qom',display:'قم'}]}:
        path.includes('assets/businesses')?{businesses:[{id:'business-fixture',name:'کسب‌وکار من'}]}:
        path.includes('assets/schema')?{schema:{properties:{size:{type:'integer',title:'متراژ'},parking:{type:'boolean',title:'پارکینگ'}},required:['size','parking']}}:
        path.includes('assets/districts')?{districts:[]}:{data:{results:[]}}}))
    ;(api.patch as jest.Mock).mockImplementation(async (_path,payload)=>({data:{...row,draft:payload}}))
    ;(api.post as jest.Mock).mockImplementation(async path=>({data:path.includes('/copy/')?{title:'عنوان ساخته‌شده',description:'متن با لحن انتخابی',tone:'professional',source:'record'}:row}))
})
function show(){return render(<MemoryRouter initialEntries={['/advertisements?ad=1']}><Divarkoob/></MemoryRouter>)}

test('prepares official category, city, known facts, amenities and single business automatically',async()=>{
    show()
    await waitFor(()=>expect(screen.getByLabelText('متراژ')).toHaveValue(110), {timeout: 8000})
    expect(screen.getByLabelText('متراژ')).toHaveValue(110)
    expect(screen.getByText('دارد',{selector:'.MuiSelect-select'})).toBeVisible()
    expect(screen.getByText('فروش آپارتمان',{selector:'.MuiSelect-select'})).toBeVisible()
    expect(screen.getByText('قم',{selector:'.MuiSelect-select'})).toBeVisible()
    expect(screen.getByText('کسب‌وکار من',{selector:'.MuiSelect-select'})).toBeVisible()
    expect(api.post).not.toHaveBeenCalled()
}, 15000)

test('builds title and copy from the chosen tone without requiring AI configuration',async()=>{
    show();fireEvent.click(await screen.findByRole('button',{name:'ساخت خودکار عنوان و متن'}))
    await waitFor(()=>expect(api.post).toHaveBeenCalledWith('advertisements/1/copy/',{tone:'professional',use_ai:false}))
    expect(await screen.findByDisplayValue('عنوان ساخته‌شده')).toBeVisible()
    expect(api.patch).not.toHaveBeenCalled()
})

test('publishing requires a review confirmation and saves the real prepared draft first',async()=>{
    show();const submit=await screen.findByRole('button',{name:'ارسال به دیوار'})
    await waitFor(()=>expect(submit).toBeEnabled());fireEvent.click(submit)
    expect(screen.getByRole('dialog',{name:'تأیید ارسال آگهی'})).toBeVisible();expect(api.post).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button',{name:'تأیید و ارسال'}))
    await waitFor(()=>expect(api.post).toHaveBeenCalledWith('advertisements/1/submit/',{confirmed:true}))
    expect(api.patch).toHaveBeenCalledWith('advertisements/1/',expect.objectContaining({city:'qom',category:'apartment-sell',business:'business-fixture',fields:{size:110,parking:true}}))
})

test('paid ad opens a Divar checkout confirmation without claiming payment succeeded',async()=>{
    ;(api.get as jest.Mock).mockImplementation(async path=>({data:path==='advertisements/'?{configured:true,connected:true,results:[{...row,status:'payment_due',post_token:'Fixture01'}]}:{data:{results:[]}}}))
    ;(api.post as jest.Mock).mockImplementation(async path=>({data:path.includes('/quote/')?{cost_rials:120000,allowed:true,payment_mode:'user'}:{...row,status:'payment_due',post_token:'Fixture01'}}))
    show();fireEvent.click(await screen.findByRole('button',{name:'مشاهدهٔ هزینهٔ انتشار'}))
    expect(await screen.findByRole('dialog',{name:'تأیید هزینهٔ انتشار'})).toBeVisible()
    expect(screen.getByRole('button',{name:'ادامه در دیوار'})).toBeEnabled()
    expect(screen.getByText(/ملکینو این مبلغ را از شما دریافت نمی‌کند/)).toBeVisible()
    expect((api.post as jest.Mock).mock.calls.some(([path])=>path.includes('/pay/'))).toBe(false)
})


test('previews unsaved edits before sending without saving or publishing them',async()=>{
    show()
    const title = await screen.findByLabelText('عنوان آگهی')
    fireEvent.change(title,{target:{value:'عنوان ویرایش‌شده برای بررسی'}})
    fireEvent.click(screen.getByRole('button',{name:'پیش‌نمایش آگهی'}))
    const dialog = screen.getByRole('dialog',{name:'پیش‌نمایش آگهی'})
    expect(within(dialog).getByRole('heading',{name:'عنوان ویرایش‌شده برای بررسی'})).toBeVisible()
    expect(within(dialog).getByText(/ظاهر نهایی آگهی در دیوار ممکن است متفاوت باشد/)).toBeVisible()
    expect(api.patch).not.toHaveBeenCalled();expect(api.post).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button',{name:'بازگشت به آگهی'}))
    expect(title).toHaveValue('عنوان ویرایش‌شده برای بررسی')
})

test('tone selector applies the chosen tone to generated copy',async()=>{
    show()
    fireEvent.click(await screen.findByRole('button',{name:/صمیمی و روشن/}))
    expect(screen.getByRole('button',{name:/صمیمی و روشن/})).toHaveAttribute('aria-pressed','true')
    fireEvent.click(screen.getByRole('button',{name:'ساخت خودکار عنوان و متن'}))
    await waitFor(()=>expect(api.post).toHaveBeenCalledWith('advertisements/1/copy/',{tone:'friendly',use_ai:false}))
})

test('selected property photos can be removed and the preview reflects that selection',async()=>{
    const photo = '/media/properties/7/review.jpg'
    const original = (api.get as jest.Mock).getMockImplementation()!
    ;(api.get as jest.Mock).mockImplementation(async(path,...args)=>path==='advertisements/'?{data:{configured:true,connected:true,ai_allowed:false,ai_configured:false,results:[{...row,photos:[photo],draft:{...row.draft,images:[photo]}}]}}:original(path,...args))
    show()
    const selected = await screen.findByRole('checkbox',{name:'انتخاب تصویر ۱'})
    expect(selected).toBeChecked()
    fireEvent.click(screen.getByRole('button',{name:'پیش‌نمایش آگهی'}))
    let dialog = screen.getByRole('dialog',{name:'پیش‌نمایش آگهی'})
    expect(within(dialog).getByAltText('تصویر انتخاب‌شدهٔ آگهی')).toHaveAttribute('src',photo)
    fireEvent.click(within(dialog).getByRole('button',{name:'بازگشت به آگهی'}))
    await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    fireEvent.click(selected);expect(selected).not.toBeChecked()
    fireEvent.click(screen.getByRole('button',{name:'پیش‌نمایش آگهی'}))
    dialog = screen.getByRole('dialog',{name:'پیش‌نمایش آگهی'})
    expect(within(dialog).queryByAltText('تصویر انتخاب‌شدهٔ آگهی')).not.toBeInTheDocument()
    expect(within(dialog).getByText('بدون تصویر انتخاب‌شده')).toBeVisible()
})

test('a failed initial load offers a retry instead of an indefinite loading state',async()=>{
    ;(api.get as jest.Mock).mockRejectedValueOnce(Error('دریافت ناموفق بود'))
    show()
    fireEvent.click(await screen.findByRole('button',{name:'تلاش مجدد'}))
    expect(await screen.findByLabelText('عنوان آگهی')).toHaveValue(row.draft.title)
    expect(screen.queryByLabelText('دریافت اطلاعات دیوارکوب')).not.toBeInTheDocument()
})

test('automatic preparation works for every selected draft and when returning to an unsaved draft', async () => {
    const get = (api.get as jest.Mock).getMockImplementation()!
    const second = {...row, id: 2, record_id: 8, draft: {...row.draft, title: 'پیش‌نویس دوم'}}
    ;(api.get as jest.Mock).mockImplementation((path, options) => path === 'advertisements/' ? Promise.resolve({data: {configured: true, connected: true, results: [row, second]}}) : get(path, options))
    show()
    await waitFor(() => expect(screen.getByText('کسب‌وکار من', {selector: '.MuiSelect-select'})).toBeVisible())
    fireEvent.click(screen.getByRole('button', {name: /پیش‌نویس دوم/}))
    await screen.findByDisplayValue('پیش‌نویس دوم')
    await waitFor(() => expect(screen.getByText('کسب‌وکار من', {selector: '.MuiSelect-select'})).toBeVisible())
    fireEvent.click(screen.getByRole('button', {name: /فروش آپارتمان قم/}))
    await screen.findByDisplayValue(row.draft.title)
    await waitFor(() => expect(screen.getByText('قم', {selector: '.MuiSelect-select'})).toBeVisible())
    expect(screen.getByText('فروش آپارتمان', {selector: '.MuiSelect-select'})).toBeVisible()
})

test('submission checks required category fields before asking for final confirmation', async () => {
    const get = (api.get as jest.Mock).getMockImplementation()!
    ;(api.get as jest.Mock).mockImplementation((path, options) => path === 'advertisements/' ? Promise.resolve({data: {configured: true, connected: true, results: [{...row, facts: {...row.facts, amenities: undefined}}]}}) : get(path, options))
    show()
    const submit = await screen.findByRole('button', {name: 'ارسال به دیوار'})
    await waitFor(() => expect(submit).toBeEnabled())
    fireEvent.click(submit)
    expect(screen.queryByRole('dialog', {name: 'تأیید ارسال آگهی'})).not.toBeInTheDocument()
    expect(api.post).not.toHaveBeenCalled()
})

test('a failed catalog request can be retried without losing edited ad text', async () => {
    const get = (api.get as jest.Mock).getMockImplementation()!
    let failed = false
    ;(api.get as jest.Mock).mockImplementation((path, options) => {
        if (path.includes('assets/catalog') && !failed) {failed = true; return Promise.reject(Error('دریافت دسته‌بندی ناموفق بود'))}
        return get(path, options)
    })
    show()
    const title = await screen.findByLabelText('عنوان آگهی')
    fireEvent.change(title, {target: {value: 'متن ویرایش‌شدهٔ کاربر'}})
    fireEvent.click(await screen.findByRole('button', {name: 'بازخوانی اطلاعات دیوار'}))
    await waitFor(() => expect(screen.getByText('فروش آپارتمان', {selector: '.MuiSelect-select'})).toBeVisible())
    expect(title).toHaveValue('متن ویرایش‌شدهٔ کاربر')
})

test('administrator receives the supported account guidance without issuing forbidden operations', () => {
    render(<CurrentUserContext.Provider value={{user: {role: 'superadmin'} as any, setUser: jest.fn()}}><MemoryRouter><Divarkoob/></MemoryRouter></CurrentUserContext.Provider>)
    expect(screen.getByText(/حساب مدیریت سامانه برای انتشار شخصی/)).toBeVisible()
    expect(screen.getByRole('link', {name: 'تنظیمات سامانه'})).toHaveAttribute('href', '/settings')
    expect(api.get).not.toHaveBeenCalled()
    expect(api.post).not.toHaveBeenCalled()
})

test('draft saving allows incomplete category fields while publication stays protected', async () => {
    const get = (api.get as jest.Mock).getMockImplementation()!
    ;(api.get as jest.Mock).mockImplementation((path, options) => path === 'advertisements/' ? Promise.resolve({data: {configured: true, connected: true, results: [{...row, facts: {...row.facts, amenities: undefined}}]}}) : get(path, options))
    show()
    await screen.findByLabelText('متراژ')
    fireEvent.click(screen.getByRole('button', {name: 'ذخیرهٔ پیش‌نویس'}))
    await screen.findByText('پیش‌نویس ذخیره شد.')
    expect(api.patch).toHaveBeenCalledTimes(1)
    expect(api.post).not.toHaveBeenCalled()
})

test('a late district response cannot replace the selected city districts', async () => {
    const get = (api.get as jest.Mock).getMockImplementation()!
    let finish!: (value: any) => void
    ;(api.get as jest.Mock).mockImplementation((path, options) => {
        if (path.includes('assets/catalog')) return Promise.resolve({data: {categories: [{slug: 'apartment-sell', display: 'فروش آپارتمان'}], cities: [{slug: 'qom', display: 'قم'}, {slug: 'tehran', display: 'تهران'}]}})
        if (path.includes('assets/districts')) return options.params.city === 'qom' ? new Promise(resolve => {finish = resolve}) : Promise.resolve({data: {districts: [{slug: 'tehran-one', display: 'محله تهران'}]}})
        return get(path, options)
    })
    show()
    await waitFor(() => expect(finish).toBeDefined())
    fireEvent.mouseDown(screen.getByText('قم', {selector: '.MuiSelect-select'}))
    fireEvent.click(screen.getByRole('option', {name: 'تهران'}))
    await waitFor(() => expect(api.get).toHaveBeenCalledWith(expect.stringContaining('assets/districts'), expect.objectContaining({params: {city: 'tehran'}})))
    await act(async () => finish({data: {districts: [{slug: 'qom-old', display: 'محله قدیمی قم'}]}}))
    fireEvent.mouseDown(screen.getByLabelText('محله در دیوار'))
    expect(await screen.findByRole('option', {name: 'محله تهران'})).toBeVisible()
    expect(screen.queryByRole('option', {name: 'محله قدیمی قم'})).not.toBeInTheDocument()
})

test('duplicate draft submissions share a single pending request', async () => {
    let finish!: (value: any) => void
    ;(api.patch as jest.Mock).mockImplementation(() => new Promise(resolve => {finish = resolve}))
    show()
    const title = await screen.findByLabelText('عنوان آگهی')
    const form = title.closest('form')!
    act(() => {fireEvent.submit(form); fireEvent.submit(form)})
    expect(api.patch).toHaveBeenCalledTimes(1)
    await act(async () => finish({data: row}))
    await screen.findByText('پیش‌نویس ذخیره شد.')
})

test('a failed record search does not show stale files as requests or claim the list is empty', async () => {
    const get = (api.get as jest.Mock).getMockImplementation()!
    ;(api.get as jest.Mock).mockImplementation((path, options) => {
        if (path === 'files/') return Promise.resolve({data: {data: {results: [{id: 55, title: 'فایل قدیمی انتخابگر'}]}}})
        if (path === 'requests/') return Promise.reject(Error('دریافت درخواست‌ها ناموفق بود'))
        return get(path, options)
    })
    show()
    await screen.findByText('فایل قدیمی انتخابگر')
    fireEvent.click(screen.getByRole('button', {name: 'جستجو و فیلترها'}))
    fireEvent.mouseDown(screen.getByText('فایل ملکی', {selector: '.MuiSelect-select'}))
    fireEvent.click(screen.getByRole('option', {name: 'درخواست ملک'}))
    await screen.findByText('دریافت درخواست‌ها ناموفق بود')
    expect(screen.queryByText('فایل قدیمی انتخابگر')).not.toBeInTheDocument()
    expect(screen.queryByText('پرونده‌ای پیدا نشد')).not.toBeInTheDocument()
})
