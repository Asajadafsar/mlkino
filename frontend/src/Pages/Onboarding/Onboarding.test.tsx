import '@testing-library/jest-dom'
import {fireEvent, render, screen, waitFor, within} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import {useSelector} from 'react-redux'
import api from '../../Core/Request'
import Onboarding from './Onboarding'
import {CurrentUserContext} from '../../Core/CurrentUser'

jest.mock('react-redux', () => ({useSelector: jest.fn()}))
jest.mock('../../Core/Request', () => ({__esModule: true, default: {get: jest.fn(), post: jest.fn()}}))

const request = {
    id: 7, name: 'دفتر نمونه', kind: 'office', tier: 'pro', phone: '09120000001',
    created_at: '2026-11-25', details: {monthly_price: 299000},
}
const base = {
    own: [], incoming: [], reviewed: [], plans: [{id: 'pro', label: 'حرفه‌ای', price: 299000, promotions: 3}],
    demo_gateway: {enabled: false, payment_instructions: 'واریز به حساب نمونه', default_result: 'success'},
}

function show(role: string, data: object, url = '/') {
    (useSelector as jest.Mock).mockReturnValue(role)
    ;(api.get as jest.Mock).mockImplementation((url: string) => Promise.resolve({data: url.endsWith('/office-handovers/')
        ? ((data as {handoverState?: object}).handoverState || {handovers: [], experts: []})
        : data}))
    ;(api.post as jest.Mock).mockResolvedValue({})
    render(<CurrentUserContext.Provider value={{user:{first_name:'آرش',last_name:'نمونه',phone:'09120000001'} as any,setUser:jest.fn()}}><MemoryRouter initialEntries={[url]}><Onboarding/></MemoryRouter></CurrentUserContext.Provider>)
}

beforeEach(() => jest.clearAllMocks())

test('applicant sees payment instructions only in the approved payment stage', async () => {
    show('user', {...base, own: [{...request, status: 'await_pay'}]})
    expect(await screen.findByRole('button', {name: 'درخواست املاکی'})).toBeDisabled()
    fireEvent.click(await screen.findByRole('button', {name: 'ادامه پرداخت'}))
    expect(await screen.findByText('واریز به حساب نمونه')).toBeVisible()
    fireEvent.change(screen.getByLabelText('شناسه پیگیری پرداخت'), {target: {value: 'bank-77'}})
    fireEvent.click(screen.getByRole('button', {name: 'ثبت شناسه پرداخت'}))
    await waitFor(() => expect(api.post).toHaveBeenCalledWith(expect.stringContaining('/7/payment/'), {payment_reference: 'bank-77'}))
    expect(await screen.findByText('شناسه پرداخت برای بررسی ارسال شد.')).toBeVisible()
})

test('mobile applicant opens expert and office forms in a dialog', async () => {
    const original = window.matchMedia
    window.matchMedia = jest.fn().mockImplementation(query => ({
        matches: query === '(max-width: 800px)', media: query, addListener: jest.fn(), removeListener: jest.fn(),
    }))
    try {
        show('user', base)
        fireEvent.click(await screen.findByRole('button', {name: 'درخواست کارشناسی'}))
        const expert = within(screen.getByRole('dialog', {name: 'درخواست تبدیل به کارشناس'}))
        expect(expert.getByLabelText('کد دفتر املاک')).toBeVisible()
        fireEvent.click(expert.getByRole('button', {name: 'بستن فرم درخواست'}))
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
        fireEvent.click(screen.getByRole('button', {name: 'درخواست املاکی'}))
        const office = within(screen.getByRole('dialog', {name: 'درخواست تبدیل به املاکی'}))
        expect(office.getByRole('group', {name: 'پلن دفتر'})).toBeVisible()
        expect(office.queryByLabelText('نوع فعالیت', {exact: false})).not.toBeInTheDocument()
    } finally {
        window.matchMedia = original
    }
})

test('admin can approve the application without entering a receipt first', async () => {
    show('superadmin', {...base, incoming: [{...request, status: 'pending', completion_percent: 100, review_actions: ['approve', 'reject', 'fix']}]})
    fireEvent.click(await screen.findByRole('button', {name: 'مشاهده درخواست دفتر نمونه'}))
    const approve = await screen.findByRole('button', {name: 'تأیید درخواست'})
    expect(screen.getByText('۱۰۰٪')).toBeVisible()
    expect(approve).toBeEnabled()
    ;(api.post as jest.Mock).mockResolvedValueOnce({data: {status: 'await_pay'}})
    fireEvent.click(approve)
    await waitFor(() => expect(api.post).toHaveBeenCalledWith(expect.stringContaining('/7/decision/'), expect.objectContaining({decision: 'approve'})))
    expect(await screen.findByText(/نقش املاکی و کد دفتر فعال شد/)).toBeVisible()
})

test('expert must confirm the selected office before filling their resume', async () => {
    show('user', base)
    fireEvent.click(await screen.findByRole('button', {name: 'درخواست کارشناسی'}))
    expect(screen.queryByLabelText('نقش در دفتر')).not.toBeInTheDocument()
    ;(api.get as jest.Mock).mockResolvedValueOnce({data: {name: 'املاک پارسیان', address: 'تهران', active_experts: 8}})
    fireEvent.change(screen.getByLabelText('کد دفتر املاک'), {target: {value: 'MK-45872'}})
    fireEvent.click(screen.getByRole('button', {name: 'بررسی کد'}))
    expect(await screen.findByText('املاک پارسیان')).toBeVisible()
    expect(screen.queryByLabelText('نقش در دفتر')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: 'تأیید دفتر و ادامه'}))
    expect(screen.getByLabelText('نقش در دفتر', {exact: false})).toBeVisible()
    expect(screen.getByLabelText('بارگذاری رزومه و مدارک')).toHaveAttribute('name', 'resume')
    fireEvent.click(screen.getByRole('checkbox', {name: 'مذاکره'}))
    expect(screen.getByRole('checkbox', {name: 'مذاکره'})).toBeChecked()
})

test('office review list supports searching applicants and opening their detail card', async () => {
    show('agency', {...base, incoming: [
        {...request, kind: 'expert', status: 'pending', name: 'علی رضایی', review_actions: ['approve', 'reject', 'fix']},
        {...request, id: 8, kind: 'expert', status: 'pending', name: 'مریم شریفی', review_actions: ['approve', 'reject', 'fix']},
    ]})
    await screen.findByRole('button', {name: 'مشاهده درخواست علی رضایی'})
    fireEvent.click(screen.getByRole('button', {name: 'جستجو و فیلترها'}))
    fireEvent.change(screen.getByLabelText('جستجو در درخواست‌ها'), {target: {value: 'مریم'}})
    expect(screen.queryByRole('button', {name: 'مشاهده درخواست علی رضایی'})).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: 'مشاهده درخواست مریم شریفی'}))
    expect(screen.getByRole('button', {name: 'تأیید همکاری'})).toBeEnabled()
})

test('office can compare server plans and start renewal', async () => {
    show('agency', {...base, subscription: {office_name: 'دفتر فعال', code: 'MK-1', tier: 'pro', active_tier: 'pro', promoted_files: []}})
    fireEvent.click(await screen.findByRole('tab', {name: 'اشتراک دفتر'}))
    expect(await screen.findByText('پلن فعلی شما')).toBeVisible()
    expect(screen.getByRole('table', {name: 'مقایسه امکانات پلن‌ها'})).toBeVisible()
    fireEvent.click(screen.getByRole('button', {name: 'پرداخت و تمدید اشتراک'}))
    expect(within(screen.getByRole('dialog')).getByRole('group', {name: 'پلن دفتر'})).toBeVisible()
    expect(screen.getByRole('button', {name: 'ارسال درخواست'})).toBeDisabled()
})


test('resume follows reference field order and persists cooperation choices through the existing API', async () => {
    show('user', base)
    fireEvent.click(await screen.findByRole('button', {name: 'درخواست کارشناسی'}))
    ;(api.get as jest.Mock).mockResolvedValueOnce({data: {name: 'دفتر نمونه', address: 'تهران', active_experts: 8}})
    fireEvent.change(screen.getByLabelText('کد دفتر املاک'), {target: {value: 'office-code'}})
    fireEvent.click(screen.getByRole('button', {name: 'بررسی کد'}))
    fireEvent.click(await screen.findByRole('button', {name: 'تأیید دفتر و ادامه'}))
    const form = screen.getByRole('form', {name: 'رزومه کارشناس'})
    expect(within(form).getByLabelText('نام و نام خانوادگی')).toHaveValue('آرش نمونه')
    expect(within(form).getByLabelText('نام و نام خانوادگی')).toHaveAttribute('readonly')
    expect(within(form).getByLabelText('شماره تماس')).toHaveValue('09120000001')
    expect(within(form).getByLabelText('شماره تماس')).toHaveAttribute('readonly')
    const names = Array.from(form.querySelectorAll('[name]')).map(element => element.getAttribute('name'))
    expect(names).toEqual(['job_title','experience_years','cooperation_types','transaction_types','focus_areas','specialties','job_details','resume'])
    expect(within(form).getByLabelText('نقش در دفتر')).toHaveValue('کارشناس')
    fireEvent.click(within(form).getByRole('button', {name: 'تمام‌وقت'}))
    fireEvent.click(within(form).getByRole('button', {name: 'خرید و فروش'}))
    fireEvent.click(within(form).getByRole('checkbox', {name: 'مذاکره'}))
    fireEvent.change(within(form).getByLabelText('توضیحات', {exact: false}), {target: {value: 'سابقه مشاوره املاک'}})
    fireEvent.submit(form)
    expect(await screen.findByText('درخواست برای بررسی ارسال شد. نتیجه در بخش اطلاعیه‌های من اعلام می‌شود.')).toBeVisible()
    const payload = (api.post as jest.Mock).mock.calls[0][1] as FormData
    expect(payload.get('code')).toBe('office-code')
    expect(payload.get('confirm_office')).toBe('true')
    expect(payload.get('specialties')).toBe('مذاکره')
    expect(payload.get('job_details')).toBe('نوع همکاری: تمام‌وقت\nحوزه فعالیت: خرید و فروش\nسابقه مشاوره املاک')
})

test('office application places profile before plan cards, comparison and submission', async () => {
    show('user', base)
    fireEvent.click(await screen.findByRole('button', {name: 'درخواست املاکی'}))
    const form = screen.getByRole('form', {name: 'درخواست دفتر املاک'})
    const profile = within(form).getByLabelText('نام دفتر', {exact: false})
    const plans = within(form).getByRole('group', {name: 'پلن دفتر'})
    const comparison = within(form).getByRole('table', {name: 'مقایسه امکانات پلن‌ها'})
    expect(profile.compareDocumentPosition(plans) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(plans.compareDocumentPosition(comparison) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(form).getByRole('button', {name: 'ارسال درخواست و ارتقای حساب'})).toBeDisabled()
})

test('an older correction note does not replace the status of a newer pending application', async () => {
    show('user', {...base, own: [
        {...request, id: 10, status: 'pending'},
        {...request, id: 7, status: 'fix', details: {review_note: 'اطلاعات قدیمی نیاز به اصلاح دارد'}},
    ]})
    await screen.findByRole('button', {name: 'درخواست املاکی'})
    expect(screen.queryByText('اطلاعات قدیمی نیاز به اصلاح دارد')).not.toBeInTheDocument()
})

test('agency sees completed requests in the list without approval actions on a completed row', async () => {
    show('agency', {...base, reviewed: [{...request, kind: 'expert', status: 'approved', name: 'کارشناس تأییدشده'}]})
    fireEvent.click(await screen.findByRole('button', {name: 'مشاهده درخواست کارشناس تأییدشده'}))
    expect(screen.queryByRole('button', {name: 'تأیید همکاری'})).not.toBeInTheDocument()
    expect(screen.getByRole('button', {name: 'مشاهده رزومه کامل'})).toBeEnabled()
})

test('office documents open inside the review panel and decision options remain available', async () => {
    const createUrl = Object.getOwnPropertyDescriptor(URL, 'createObjectURL')
    const revokeUrl = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL')
    Object.defineProperty(URL, 'createObjectURL', {configurable: true, value: jest.fn(() => 'blob:license')})
    Object.defineProperty(URL, 'revokeObjectURL', {configurable: true, value: jest.fn()})
    try {
        const url = '/api/accounts/role-applications/7/documents/license/'
        show('superadmin', {...base, incoming: [{...request, status: 'pending', review_actions: ['approve', 'reject', 'fix'],
            documents: {logo: '/api/accounts/role-applications/7/documents/logo/', license: url}}]})
        fireEvent.click(await screen.findByRole('button', {name: 'مشاهده درخواست دفتر نمونه'}))
        const open = await screen.findByRole('button', {name: 'مشاهدهٔ پروانه کسب'})
        ;(api.get as jest.Mock).mockResolvedValueOnce({data: new Blob(['image'], {type: 'image/webp'})})
        fireEvent.click(open)
        const dialog = await screen.findByRole('dialog', {name: 'پروانه کسب'})
        expect(within(dialog).getByRole('img', {name: 'پروانه کسب'})).toHaveAttribute('src', 'blob:license')
        fireEvent.click(within(dialog).getByRole('button', {name: 'بستن'}))
        expect(api.get).toHaveBeenCalledWith(url, expect.objectContaining({responseType: 'blob'}))
        expect(screen.getByRole('button', {name: 'تأیید درخواست'})).toBeEnabled()
    } finally {
        if (createUrl) Object.defineProperty(URL, 'createObjectURL', createUrl)
        if (revokeUrl) Object.defineProperty(URL, 'revokeObjectURL', revokeUrl)
    }
})

test('office conversion requires accepting the current rules and sends their version', async () => {
    show('expert', {...base, office_transition: {rules: ['پرونده‌ها در دفتر قبلی می‌ماند.'], version: 'latest-version'}})
    fireEvent.click(await screen.findByRole('button', {name: 'درخواست املاکی'}))
    const form = screen.getByRole('form', {name: 'درخواست دفتر املاک'})
    expect(within(form).getByText('پرونده‌ها در دفتر قبلی می‌ماند.')).toBeVisible()
    fireEvent.click(within(form).getByRole('checkbox', {name: 'قوانین ملکینو را می‌پذیرم.'}))
    const submit = within(form).getByRole('button', {name: 'ارسال درخواست و ارتقای حساب'})
    expect(submit).toBeDisabled()
    fireEvent.click(within(form).getByRole('checkbox', {name: 'قوانین تبدیل کارشناس به املاکی را خواندم و می‌پذیرم.'}))
    expect(submit).toBeEnabled()
    fireEvent.submit(form)
    await waitFor(() => expect(api.post).toHaveBeenCalled())
    const payload = (api.post as jest.Mock).mock.calls[0][1] as FormData
    expect(payload.get('accept_transition_terms')).toBe('true')
    expect(payload.get('transition_rules_version')).toBe('latest-version')
})

test('old office can choose a replacement expert and see the completed handover', async () => {
    const row = {id: 12, former_expert: 'کارشناس پیشین', successor: null, created_at: '2026-12-01'}
    show('agency', {...base, handoverState: {handovers: [row], experts: [{id: 34, name: 'مینا مرادی'}]}})
    fireEvent.click(await screen.findByRole('tab', {name: 'کارشناسان و پرونده‌ها'}))
    expect(await screen.findByText('کارشناس پیشین')).toBeVisible()
    const assign = screen.getByRole('button', {name: 'واگذاری پرونده‌ها'})
    expect(assign).toBeDisabled()
    fireEvent.mouseDown(screen.getByRole('combobox', {name: 'کارشناس جایگزین'}))
    fireEvent.click(await screen.findByRole('option', {name: 'مینا مرادی'}))
    ;(api.post as jest.Mock).mockResolvedValueOnce({data: {...row, successor: 'مینا مرادی', assigned_at: '2026-12-02'}})
    fireEvent.click(assign)
    expect(await screen.findByText(/به مینا مرادی واگذار شد/)).toBeVisible()
    expect(api.post).toHaveBeenCalledWith(expect.stringContaining('/office-handovers/12/'), {expert_id: '34'})
})

test('Zibal is offered for paid applications without the manual receipt field', async () => {
    show('agency', {...base, payment_provider: 'zibal', own: [{...request, status: 'await_pay'}]})
    fireEvent.click(await screen.findByRole('button', {name: 'ادامه پرداخت'}))
    expect(await screen.findByRole('button', {name: 'پرداخت از طریق زیبال'})).toBeVisible()
    expect(screen.queryByLabelText('شناسه پیگیری پرداخت')).not.toBeInTheDocument()
})

test('a reviewer follows a notification to the specific request and must enter the rejection reason', async () => {
    show('agency', {...base, incoming: [
        {...request, kind: 'expert', status: 'pending', name: 'متقاضی اول', review_actions: ['approve', 'reject']},
        {...request, id: 8, kind: 'expert', status: 'pending', name: 'متقاضی دوم', details: {job_details: 'رزومهٔ متقاضی دوم'}, review_actions: ['approve', 'reject']},
    ]}, '/role-applications?application=8')
    expect(await screen.findByText('رزومهٔ متقاضی دوم')).toBeVisible()
    const reject = screen.getByRole('button', {name: 'رد درخواست'})
    fireEvent.click(reject)
    expect(await screen.findByText('علت رد یا توضیح اصلاح را وارد کنید.')).toBeVisible()
    expect(api.post).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('علت رد یا توضیح اصلاحات'), {target: {value: 'سابقهٔ مرتبط کافی نیست.'}})
    fireEvent.click(reject)
    await waitFor(() => expect(api.post).toHaveBeenCalledWith(expect.stringContaining('/8/decision/'),
        expect.objectContaining({decision: 'reject', review_note: 'سابقهٔ مرتبط کافی نیست.'})))
})

test('the applicant can read the stored rejection reason in request history', async () => {
    show('user', {...base, own: [{...request, kind: 'expert', status: 'rejected', details: {review_note: 'مدارک ناقص است.'}}]},
        '/role-applications?application=7')
    expect(await screen.findByText('علت رد: مدارک ناقص است.')).toBeVisible()
})

test('office subscription identifies the office role and hides conversion to office', async () => {
    show('agency', base)
    fireEvent.click(await screen.findByRole('tab', {name: 'درخواست‌های من'}))
    expect(await screen.findByText('حساب املاکی')).toBeVisible()
    expect(screen.queryByRole('button', {name: 'درخواست املاکی'})).not.toBeInTheDocument()
    expect(screen.getByRole('link', {name: 'ویرایش پروفایل دفتر'})).toHaveAttribute('href', '/profile?tab=professional')
})

test('an active expert sees office conversion and does not see a move to another office', async () => {
    show('expert', base)
    expect(await screen.findByRole('button', {name: 'درخواست املاکی'})).toBeEnabled()
    expect(screen.queryByRole('button', {name: 'درخواست کارشناسی'})).not.toBeInTheDocument()
})


test('reviews are closed until selected and notification details can be dismissed', async () => {
    show('superadmin', {...base, incoming: [{...request, status: 'pending', review_actions: ['approve']}]}, '/role-applications?application=7')
    expect(await screen.findByRole('dialog', {name: 'بررسی درخواست'})).toBeVisible()
    fireEvent.click(screen.getByRole('button', {name: 'بستن جزئیات درخواست'}))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.queryByRole('button', {name: 'تأیید درخواست'})).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: 'مشاهده درخواست دفتر نمونه'}))
    expect(screen.getByRole('button', {name: 'تأیید درخواست'})).toBeEnabled()
})

test('office separates reviews, subscription and empty expert management', async () => {
    show('agency', {...base, subscription: {office_name: 'دفتر فعال', code: 'MK-1', tier: 'pro', active_tier: 'pro', promoted_files: []}})
    await screen.findByRole('tab', {name: 'اشتراک دفتر'})
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByText('پلن فعلی شما')).not.toBeInTheDocument()
    expect(screen.getByRole('button', {name: 'جستجو و فیلترها'})).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('button', {name: 'بازخوانی'})).toBeEnabled()
    fireEvent.click(screen.getByRole('tab', {name: 'کارشناسان و پرونده‌ها'}))
    expect(await screen.findByText(/هنوز کارشناس یا پرونده‌ای/)).toBeVisible()
    expect(screen.queryByRole('button', {name: 'جستجو و فیلترها'})).not.toBeInTheDocument()
})

test('expert resume draft is retained when going back to the same office', async () => {
    show('user', base)
    fireEvent.click(await screen.findByRole('button', {name: 'درخواست کارشناسی'}))
    ;(api.get as jest.Mock).mockResolvedValueOnce({data: {name: 'املاک پارسیان', address: 'تهران', active_experts: 8}})
    fireEvent.change(screen.getByLabelText('کد دفتر املاک'), {target: {value: 'MK-45872'}})
    fireEvent.click(screen.getByRole('button', {name: 'بررسی کد'}))
    fireEvent.click(await screen.findByRole('button', {name: 'تأیید دفتر و ادامه'}))
    const description = screen.getByLabelText('توضیحات', {exact: false})
    fireEvent.change(description, {target: {value: 'رزومه تکمیل نشده'}})
    fireEvent.click(screen.getByRole('button', {name: 'بازگشت به انتخاب دفتر'}))
    expect(description).not.toBeVisible()
    fireEvent.click(screen.getByRole('button', {name: 'تأیید دفتر و ادامه'}))
    expect(screen.getByLabelText('توضیحات', {exact: false})).toHaveValue('رزومه تکمیل نشده')
})

test('review pagination does not duplicate a request present in both server lists', async () => {
    const rows = Array.from({length: 11}, (_, i) => ({...request, id: i + 1, name: 'متقاضی ' + (i + 1), status: 'pending'}))
    show('agency', {...base, incoming: rows, reviewed: [rows[0]]})
    expect(await screen.findAllByRole('button', {name: /^مشاهده درخواست/})).toHaveLength(10)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: 'صفحهٔ بعد'}))
    expect(screen.getByRole('button', {name: 'مشاهده درخواست متقاضی 11'})).toBeVisible()
    expect(screen.queryByRole('button', {name: 'مشاهده درخواست متقاضی 1'})).not.toBeInTheDocument()
})


test('office reopening notification activates the matching administration tab', async () => {
    show('superadmin', {...base, office_reopenings: [{id: 20, name: 'دفتر بازگشایی', code: 'MK-20', requested_at: '2026-12-12'}]}, '/role-applications#office-reopenings')
    expect(await screen.findByText('دفتر بازگشایی')).toBeVisible()
    expect(screen.getByRole('tab', {name: 'بازگشایی دفترها'})).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByRole('button', {name: 'جستجو و فیلترها'})).not.toBeInTheDocument()
})

test('an agency notification for its own request opens its history instead of the review inbox', async () => {
    show('agency', {...base, own: [{...request, kind: 'expert', status: 'fix', details: {review_note: 'رزومه خود را تکمیل کنید.'}}]}, '/role-applications?application=7')
    await waitFor(() => expect(screen.getByRole('tab', {name: 'درخواست‌های من'})).toHaveAttribute('aria-selected', 'true'))
    expect(screen.getByText('توضیح اصلاح: رزومه خود را تکمیل کنید.')).toBeVisible()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})


test('an initial request failure offers one retry state and recovers the workspace', async () => {
    show('user', base)
    ;(api.get as jest.Mock).mockRejectedValueOnce({response: {data: {detail: 'خطای دریافت نمونه'}}})
    expect(await screen.findByText('خطای دریافت نمونه')).toBeVisible()
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', {name: 'تلاش دوباره'}))
    expect(await screen.findByRole('button', {name: 'درخواست کارشناسی'})).toBeEnabled()
    expect(screen.queryByText('خطای دریافت نمونه')).not.toBeInTheDocument()
})


test('subscription reviews show plan information without office document requirements', async () => {
    show('superadmin', {...base, incoming: [{...request, kind: 'upgrade', status: 'pending', review_actions: ['approve', 'reject']}]})
    fireEvent.click(await screen.findByRole('button', {name: 'مشاهده درخواست دفتر نمونه'}))
    const dialog = within(screen.getByRole('dialog', {name: 'بررسی درخواست'}))
    expect(dialog.getByText('جزئیات درخواست اشتراک')).toBeVisible()
    expect(dialog.getByText('خلاصهٔ اشتراک')).toBeVisible()
    expect(dialog.queryByText('لوگوی دفتر')).not.toBeInTheDocument()
    expect(dialog.queryByText('نشانی دفتر')).not.toBeInTheDocument()
    expect(dialog.getByRole('button', {name: 'تأیید درخواست'})).toBeEnabled()
})

test('hiring shows the exact office commission and requires explicit acceptance',async()=>{
    show('user',base)
    fireEvent.click(await screen.findByRole('button',{name:'درخواست کارشناسی'}))
    ;(api.get as jest.Mock).mockResolvedValueOnce({data:{name:'دفتر نمونه',address:'تهران',active_experts:1,commission_offer:{percent:'35.0000',version:'d:7',source:'default',base:'مجموع کمیسیون بدون مالیات افزوده'}}})
    fireEvent.change(screen.getByLabelText('کد دفتر املاک'),{target:{value:'0001'}})
    fireEvent.click(screen.getByRole('button',{name:'بررسی کد'}))
    expect(await screen.findByText(/کمیسیون شما در این دفتر: ۳۵٪/)).toBeVisible()
    fireEvent.click(screen.getByRole('button',{name:'تأیید دفتر و ادامه'}))
    const form=screen.getByRole('form',{name:'رزومه کارشناس'})
    expect(within(form).getByRole('button',{name:'ارسال درخواست همکاری'})).toBeDisabled()
    fireEvent.click(within(form).getByRole('checkbox',{name:'درصد کمیسیون و مبنای محاسبهٔ این دفتر را خواندم و می‌پذیرم.'}))
    fireEvent.click(within(form).getByRole('checkbox',{name:'مذاکره'}))
    fireEvent.change(within(form).getByLabelText('توضیحات',{exact:false}),{target:{value:'همکاری با دفتر'}})
    fireEvent.submit(form)
    await waitFor(()=>expect(api.post).toHaveBeenCalled())
    const payload=(api.post as jest.Mock).mock.calls[0][1] as FormData
    expect(payload.get('accept_commission')).toBe('true')
    expect(payload.get('commission_version')).toBe('d:7')
})
