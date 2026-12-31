import '@testing-library/jest-dom'
import {fireEvent, render, screen, waitFor} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import OfficeAccounting from './OfficeAccounting'
import {CurrentUserContext} from '../../Core/CurrentUser'
import api from '../../Core/Request'

jest.mock('../../Core/Request', () => ({__esModule: true, default: {get: jest.fn(), post: jest.fn()}}))
jest.mock('../../Components/Filter/DatePicker', () => ({__esModule: true, default: ({item, value, onChange}: any) => <input aria-label={item.label} value={value || ''} onChange={event => onChange(event.target.value)}/>}))
const commission = {id: 31, title: 'کمیسیون ملک نمونه', expert_id: 3, expert_name: 'کارشناس نمونه',
    owner: {name: 'مالک نمونه', phone: '09120000001', referrer: 'معرف مالک', commission: '1000'},
    customer: {name: 'مشتری نمونه', phone: '09120000002', referrer: 'معرف مشتری', commission: '2000'},
    amount: '3000', received: '1000', outstanding: '2000', owner_received: '1000', customer_received: '0',
    expert_share: '1200', expert_earned: '400', expert_paid: '100', expert_balance: '300', receipts: [], settlements: []}
let managed = true
beforeAll(() => {Object.defineProperty(globalThis, 'crypto', {value: require('crypto').webcrypto, configurable: true})})
beforeEach(() => {
    jest.clearAllMocks(); managed = true
    ;(api.get as jest.Mock).mockImplementation(async (_path, config) => ({data: {data: config?.params?.options ? {offices: [{id: 2, name: 'دفتر نمونه'}]} : {
        results: config?.params?.view === 'experts' ? [{id: 3, name: 'کارشناس نمونه', share: '1200', earned: '400', received: '100', balance: '300', count: 1}] : [commission],
        total_results: 1, summary: {received: '1000', expenses: '50', expert_paid: '100', cash_balance: '850'},
        experts:[{id:3,name:'کارشناس نمونه'},{id:4,name:'کارشناس دوم'}], partner_offices:[{id:5,name:'دفتر همکار نمونه'}], tax_mode:'included', can_manage:managed,
    }}}))
    ;(api.post as jest.Mock).mockResolvedValue({data: {data: {id: 50}}})
})
function show(role = 'agency') {
    return render(<CurrentUserContext.Provider value={{user: {id: 2, role} as any, setUser: jest.fn()}}><MemoryRouter><OfficeAccounting/></MemoryRouter></CurrentUserContext.Provider>)
}
const input = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), {target: {value}})
async function select(label: string, value: string) {
    fireEvent.mouseDown(screen.getByLabelText(label)); fireEvent.click(await screen.findByRole('option', {name: value}))
}

test('shows both parties, each referrer and actual receipts from the server', async () => {
    show()
    expect(await screen.findByText('کمیسیون ملک نمونه')).toBeVisible()
    expect(screen.getByText('معرف: معرف مالک')).toBeVisible()
    expect(screen.getByText('معرف: معرف مشتری')).toBeVisible()
    expect(screen.getByText('09120000001')).toBeVisible()
    expect(api.post).not.toHaveBeenCalled()
    expect((api.get as jest.Mock).mock.calls.some(([, config]) => config?.params?.workspace_id === '2')).toBe(true)
})

test('creates an expense with formatted currency and retains its key when retrying', async () => {
    ;(api.post as jest.Mock).mockRejectedValueOnce({response: {data: {message: 'ثبت انجام نشد'}}}).mockResolvedValue({data: {data: {id: 50}}})
    show(); fireEvent.click(await screen.findByRole('button', {name: 'ثبت هزینه'}))
    input('شرح', 'اجارهٔ دفتر'); input('دستهٔ هزینه', 'اجاره'); input('مبلغ (تومان)', '2500000')
    expect(screen.getByLabelText('مبلغ (تومان)')).toHaveValue('2,500,000')
    fireEvent.click(screen.getByRole('button', {name: 'ثبت نهایی'}))
    await screen.findByText('ثبت انجام نشد')
    const first = (api.post as jest.Mock).mock.calls[0][1]
    expect(first).toMatchObject({kind: 'expense', amount: '2500000', category: 'اجاره', workspace_id: 2})
    expect(first.idempotency_key).toHaveLength(36)
    fireEvent.click(screen.getByRole('button', {name: 'ثبت نهایی'}))
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2))
    expect((api.post as jest.Mock).mock.calls[1][1].idempotency_key).toBe(first.idempotency_key)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
})

test.each([
    ['-1000', '-1,000'],
    ['-1,000', '-1,000'],
    ['-0.50', '-0.50'],
    ['−۱٬۰۰۰', '-1,000'],
    ['-١٠٠٠', '-1,000'],
])('negative expense %s remains negative, shows a field error and cannot submit', async (raw, formatted) => {
    show(); fireEvent.click(await screen.findByRole('button', {name: 'ثبت هزینه'}))
    input('شرح', 'هزینهٔ آزمایشی'); input('دستهٔ هزینه', 'آزمایش')
    input('مبلغ (تومان)', raw)
    const amount = screen.getByLabelText('مبلغ (تومان)')
    expect(amount).toHaveValue(formatted)
    expect(amount).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('مبلغ هزینه نمی‌تواند منفی باشد.')).toBeVisible()
    expect(screen.getByRole('button', {name: 'ثبت نهایی'})).toBeDisabled()
    fireEvent.submit(amount.closest('form')!)
    expect(api.post).not.toHaveBeenCalled()
})

test('typing the minus sign first does not turn the following digits into a positive expense', async () => {
    show(); fireEvent.click(await screen.findByRole('button', {name: 'ثبت هزینه'}))
    for (const value of ['-', '-1', '-10', '-1000']) {
        input('مبلغ (تومان)', value)
        expect(screen.getByLabelText('مبلغ (تومان)')).toHaveValue(value === '-1000' ? '-1,000' : value)
        expect(screen.getByRole('button', {name: 'ثبت نهایی'})).toBeDisabled()
    }
    expect(api.post).not.toHaveBeenCalled()
})

test.each(['1250.50', '۱٬۲۵۰٫۵۰'])('correcting a negative expense to %s clears its error and submits only that correction', async corrected => {
    show(); fireEvent.click(await screen.findByRole('button', {name: 'ثبت هزینه'}))
    input('شرح', 'هزینهٔ اصلاح‌شده'); input('دستهٔ هزینه', 'آزمایش')
    input('مبلغ (تومان)', '2500')
    expect(screen.getByRole('button', {name: 'ثبت نهایی'})).toBeEnabled()
    input('مبلغ (تومان)', '-1000')
    expect(screen.getByRole('button', {name: 'ثبت نهایی'})).toBeDisabled()
    expect(api.post).not.toHaveBeenCalled()
    input('مبلغ (تومان)', corrected)
    expect(screen.getByLabelText('مبلغ (تومان)')).toHaveValue('1,250.50')
    expect(screen.getByLabelText('مبلغ (تومان)')).toHaveAttribute('aria-invalid', 'false')
    expect(screen.queryByText('مبلغ هزینه نمی‌تواند منفی باشد.')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: 'ثبت نهایی'}))
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('workflows/office-accounting/', expect.objectContaining({kind: 'expense', amount: '1250.50'})))
    expect(api.post).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
})

test('empty and zero expense amounts cannot be submitted', async () => {
    show(); fireEvent.click(await screen.findByRole('button', {name: 'ثبت هزینه'}))
    input('شرح', 'هزینهٔ آزمایشی'); input('دستهٔ هزینه', 'آزمایش')
    expect(screen.getByRole('button', {name: 'ثبت نهایی'})).toBeDisabled()
    input('مبلغ (تومان)', '0')
    expect(screen.getByText('مبلغ هزینه باید بیشتر از صفر باشد.')).toBeVisible()
    expect(screen.getByRole('button', {name: 'ثبت نهایی'})).toBeDisabled()
    fireEvent.submit(screen.getByLabelText('مبلغ (تومان)').closest('form')!)
    expect(api.post).not.toHaveBeenCalled()
})

test('creates a two-party commission with independent introductions and expert share', async () => {
    show();fireEvent.click(await screen.findByRole('button', {name: 'ثبت کمیسیون'}))
    input('شرح', 'کمیسیون قرارداد');input('نام مالک / فروشنده', 'مالک تازه');input('موبایل مالک / فروشنده', '09120000011')
    input('معرف مالک / فروشنده', 'معرف یک');input('کمیسیون مالک / فروشنده (تومان)', '1000000')
    input('نام خریدار / مستأجر', 'مشتری تازه');input('موبایل خریدار / مستأجر', '09120000012')
    input('معرف خریدار / مستأجر', 'معرف دو');input('کمیسیون خریدار / مستأجر (تومان)', '2000000')
    await select('کارشناس پرونده', 'کارشناس نمونه');input('سهم کارشناس (درصد)', '40')
    fireEvent.click(screen.getByRole('button', {name: 'ثبت نهایی'}))
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('workflows/office-accounting/', expect.objectContaining({kind:'commission', allocations:[{kind:'expert',beneficiary_id:3,mode:'percent',value:'40'}], expected_tax_mode:'included',
        owner: expect.objectContaining({name: 'مالک تازه', referrer: 'معرف یک', commission: '1000000'}),
        customer: expect.objectContaining({referrer: 'معرف دو', commission: '2000000'})})))
})

test('blocks a receipt above the selected party balance before submitting', async () => {
    show();fireEvent.click(await screen.findByRole('button', {name: 'ثبت دریافتی طرفین'}))
    input('مبلغ (تومان)', '1')
    fireEvent.click(screen.getByRole('button', {name: 'ثبت نهایی'}))
    expect(await screen.findByText('مبلغ از ماندهٔ این طرف بیشتر است.')).toBeVisible()
    expect(api.post).not.toHaveBeenCalled()
    await select('پرداخت‌کننده', 'خریدار / مستأجر: مشتری نمونه')
    input('مبلغ (تومان)', '500');fireEvent.click(screen.getByRole('button', {name: 'ثبت نهایی'}))
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('workflows/office-accounting/31/receive/', expect.objectContaining({amount: '500', side: 'customer'})))
})

test('records an expert payment only up to the collected entitlement', async () => {
    show();fireEvent.click(await screen.findByRole('button', {name: 'پرداخت سهم کارشناس'}))
    input('مبلغ (تومان)', '301');fireEvent.click(screen.getByRole('button', {name: 'ثبت نهایی'}))
    expect(await screen.findByText('مبلغ از سهم قابل پرداخت کارشناس بیشتر است.')).toBeVisible();expect(api.post).not.toHaveBeenCalled()
    input('مبلغ (تومان)', '200');fireEvent.click(screen.getByRole('button', {name: 'ثبت نهایی'}))
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('workflows/office-accounting/31/settle/', expect.objectContaining({amount: '200'})))
    expect(await screen.findByText('پرداخت ثبت شد و جمع دریافتی کارشناس به‌روز شد.')).toBeVisible()
})

test('experts can read their figures without receiving mutation controls', async () => {
    managed = false;show('expert');await screen.findByText('کمیسیون ملک نمونه')
    for (const name of ['ثبت کمیسیون', 'ثبت هزینه', 'پرداخت سهم کارشناس', 'ثبت دریافتی طرفین']) expect(screen.queryByRole('button', {name})).not.toBeInTheDocument()
    expect(screen.queryByRole('tab', {name: 'هزینه‌های دفتر'})).not.toBeInTheDocument()
    expect(api.post).not.toHaveBeenCalled()
})

test('expert summary distinguishes agreed share, collected entitlement and actual receipts', async () => {
    show();await screen.findByText('کمیسیون ملک نمونه');fireEvent.click(screen.getByRole('tab', {name: 'دریافتی کارشناسان'}))
    expect(await screen.findByText('جمع دریافتی واقعی')).toBeVisible()
    expect(screen.getByText('سهم توافق‌شده')).toBeVisible()
    expect(screen.getByText('سهم حاصل از وصول')).toBeVisible()
    expect(screen.getByText('ماندهٔ قابل پرداخت')).toBeVisible()
})

async function readyCommission(role = 'agency') {
    show(role); fireEvent.click(await screen.findByRole('button', {name: 'ثبت کمیسیون'}))
    input('شرح', 'کمیسیون بررسی سهم')
    input('نام مالک / فروشنده', 'مالک بررسی'); input('موبایل مالک / فروشنده', '09120000011')
    input('کمیسیون مالک / فروشنده (تومان)', '1000')
    input('نام خریدار / مستأجر', 'متقاضی بررسی'); input('موبایل خریدار / مستأجر', '09120000012')
    input('کمیسیون خریدار / مستأجر (تومان)', '2000')
    await select('کارشناس پرونده', 'کارشناس نمونه')
}

describe('BUG-35 immediate commission share validation', () => {
    test.each(['150', '۱۵۰', '١٥٠', '100.01'])('rejects percentage %s visibly and blocks native and programmatic submission', async value => {
        await readyCommission()
        input('سهم کارشناس (درصد)', value)
        const field = screen.getByLabelText('سهم کارشناس (درصد)')
        expect(field).toHaveAttribute('aria-invalid', 'true')
        expect(field).toHaveAccessibleDescription('سهم کارشناس باید بین ۰ تا ۱۰۰ درصد باشد.')
        expect(screen.getByRole('button', {name: 'ثبت نهایی'})).toBeDisabled()
        fireEvent.click(screen.getByRole('button', {name: 'ثبت نهایی'}))
        fireEvent.submit(field.closest('form')!)
        expect(api.post).not.toHaveBeenCalled()
    })

    test.each(['-1', '−۱', '-١'])('does not silently convert negative share %s into a positive percentage', async value => {
        await readyCommission()
        input('سهم کارشناس (درصد)', value)
        const field = screen.getByLabelText('سهم کارشناس (درصد)')
        expect(field).toHaveValue('-1')
        expect(field).toHaveAccessibleDescription('سهم کارشناس نمی‌تواند منفی باشد.')
        expect(screen.getByRole('button', {name: 'ثبت نهایی'})).toBeDisabled()
        fireEvent.submit(field.closest('form')!)
        expect(api.post).not.toHaveBeenCalled()
    })

    test.each(['0', '40', '99.99', '100', '۴۰٫۵۰'])('correcting an invalid percentage to %s clears the field error and submits the corrected value', async value => {
        await readyCommission()
        input('سهم کارشناس (درصد)', '150')
        expect(screen.getByRole('button', {name: 'ثبت نهایی'})).toBeDisabled()
        input('سهم کارشناس (درصد)', value)
        expect(screen.getByLabelText('سهم کارشناس (درصد)')).toHaveAttribute('aria-invalid', 'false')
        expect(screen.queryByText('سهم کارشناس باید بین ۰ تا ۱۰۰ درصد باشد.')).not.toBeInTheDocument()
        expect(screen.getByRole('button', {name: 'ثبت نهایی'})).toBeEnabled()
        fireEvent.click(screen.getByRole('button', {name: 'ثبت نهایی'}))
        await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1))
        const submitted = (api.post as jest.Mock).mock.calls[0][1]
        expect(submitted.allocations[0].mode).toBe('percent')
        expect(Number(submitted.allocations[0].value)).toBe(Number(value === '۴۰٫۵۰' ? '40.50' : value))
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })

    test('an empty share cannot submit, while an explicit zero remains valid', async () => {
        await readyCommission()
        expect(screen.getByRole('button', {name: 'ثبت نهایی'})).toBeDisabled()
        input('سهم کارشناس (درصد)', '0')
        expect(screen.getByRole('button', {name: 'ثبت نهایی'})).toBeEnabled()
        input('سهم کارشناس (درصد)', '')
        expect(screen.getByRole('button', {name: 'ثبت نهایی'})).toBeDisabled()
        fireEvent.submit(screen.getByLabelText('سهم کارشناس (درصد)').closest('form')!)
        expect(api.post).not.toHaveBeenCalled()
    })

    test('switching between percentage and fixed amount revalidates the same value', async () => {
        await readyCommission()
        input('سهم کارشناس (درصد)', '150')
        expect(screen.getByRole('button', {name: 'ثبت نهایی'})).toBeDisabled()
        await select('نوع سهم کارشناس', 'مبلغ ثابت')
        expect(screen.getByLabelText('سهم کارشناس (تومان)')).toHaveValue('150')
        expect(screen.getByRole('button', {name: 'ثبت نهایی'})).toBeEnabled()
        await select('نوع سهم کارشناس', 'درصدی از کل کمیسیون')
        expect(screen.getByLabelText('سهم کارشناس (درصد)')).toHaveAttribute('aria-invalid', 'true')
        expect(screen.getByRole('button', {name: 'ثبت نهایی'})).toBeDisabled()
        expect(api.post).not.toHaveBeenCalled()
    })

    test('fixed share follows commission totals and can never be negative', async () => {
        await readyCommission()
        await select('نوع سهم کارشناس', 'مبلغ ثابت')
        input('سهم کارشناس (تومان)', '3000')
        expect(screen.getByRole('button', {name: 'ثبت نهایی'})).toBeEnabled()
        input('کمیسیون خریدار / مستأجر (تومان)', '1000')
        expect(screen.getByLabelText('سهم کارشناس (تومان)')).toHaveAccessibleDescription('سهم ثابت کارشناس نباید از جمع کمیسیون بیشتر باشد.')
        expect(screen.getByRole('button', {name: 'ثبت نهایی'})).toBeDisabled()
        fireEvent.submit(screen.getByLabelText('سهم کارشناس (تومان)').closest('form')!)
        expect(api.post).not.toHaveBeenCalled()
        input('کمیسیون مالک / فروشنده (تومان)', '2000')
        expect(screen.getByRole('button', {name: 'ثبت نهایی'})).toBeEnabled()
        input('سهم کارشناس (تومان)', '-10')
        expect(screen.getByLabelText('سهم کارشناس (تومان)')).toHaveValue('-10')
        expect(screen.getByRole('button', {name: 'ثبت نهایی'})).toBeDisabled()
        input('سهم کارشناس (تومان)', '3000')
        fireEvent.click(screen.getByRole('button', {name: 'ثبت نهایی'}))
        await waitFor(() => expect(api.post).toHaveBeenCalledWith('workflows/office-accounting/', expect.objectContaining({allocations:[{kind:'expert',beneficiary_id:3,mode:'amount',value:'3000'}]})))
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    }, 15000)

    test('the validation also applies when API grants financial management to an expert', async () => {
        await readyCommission('expert')
        input('سهم کارشناس (درصد)', '150')
        expect(screen.getByRole('button', {name: 'ثبت نهایی'})).toBeDisabled()
        fireEvent.submit(screen.getByLabelText('سهم کارشناس (درصد)').closest('form')!)
        expect(api.post).not.toHaveBeenCalled()
    })

    test('fixed-share comparison respects the two-decimal currency precision', async () => {
        await readyCommission()
        await select('نوع سهم کارشناس', 'مبلغ ثابت')
        input('کمیسیون مالک / فروشنده (تومان)', '0.1')
        input('کمیسیون خریدار / مستأجر (تومان)', '0.7')
        input('سهم کارشناس (تومان)', '0.81')
        expect(screen.getByRole('button', {name: 'ثبت نهایی'})).toBeDisabled()
        input('سهم کارشناس (تومان)', '0.80')
        expect(screen.getByLabelText('سهم کارشناس (تومان)')).toHaveAttribute('aria-invalid', 'false')
        expect(screen.getByRole('button', {name: 'ثبت نهایی'})).toBeEnabled()
        fireEvent.click(screen.getByRole('button', {name: 'ثبت نهایی'}))
        await waitFor(() => expect(api.post).toHaveBeenCalledWith('workflows/office-accounting/', expect.objectContaining({allocations:[{kind:'expert',beneficiary_id:3,mode:'amount',value:'0.80'}]})))
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    }, 15000)

})


test('allows a one-sided commission without forcing an expert or empty optional components',async()=>{
    show();fireEvent.click(await screen.findByRole('button',{name:'ثبت کمیسیون'}))
    input('شرح','کمیسیون بدون کارشناس');input('نام مالک / فروشنده','فروشنده');input('موبایل مالک / فروشنده','09120000011');input('کمیسیون مالک / فروشنده (تومان)','1000')
    expect(screen.getByRole('button',{name:'ثبت نهایی'})).toBeEnabled()
    fireEvent.click(screen.getByRole('button',{name:'ثبت نهایی'}))
    await waitFor(()=>expect(api.post).toHaveBeenCalledWith('workflows/office-accounting/',expect.objectContaining({kind:'commission',allocations:[],customer:expect.objectContaining({commission:'0'})})))
})

test('submits independent expert, partner and tax allocations and leaves office remainder automatic',async()=>{
    await readyCommission()
    input('سهم کارشناس (درصد)','40')
    fireEvent.click(screen.getByRole('button',{name:'افزودن کارشناس'}))
    await select('کارشناس ردیف 2','کارشناس دوم');input('مقدار سهم ردیف 2 (درصد)','10')
    fireEvent.click(screen.getByRole('button',{name:'افزودن دفتر همکار'}))
    await select('دفتر همکار ردیف 3','دفتر همکار نمونه');input('مقدار سهم ردیف 3 (درصد)','20')
    input('مالیات (درصد)','10')
    fireEvent.click(screen.getByRole('button',{name:'ثبت نهایی'}))
    await waitFor(()=>expect(api.post).toHaveBeenCalledWith('workflows/office-accounting/',expect.objectContaining({allocations:[
        {kind:'expert',beneficiary_id:3,mode:'percent',value:'40'},
        {kind:'expert',beneficiary_id:4,mode:'percent',value:'10'},
        {kind:'partner_office',beneficiary_id:5,mode:'percent',value:'20'},
        {kind:'tax',mode:'percent',value:'10'},
    ]})))
})

test('duplicate beneficiaries and excessive combined shares block submission before API calls',async()=>{
    await readyCommission();input('سهم کارشناس (درصد)','70');input('مالیات (درصد)','40')
    expect(screen.getByRole('button',{name:'ثبت نهایی'})).toBeDisabled()
    expect(screen.getByText(/جمع سهم‌ها از کمیسیون بیشتر است/)).toBeVisible()
    input('مالیات (درصد)','10');fireEvent.click(screen.getByRole('button',{name:'افزودن کارشناس'}))
    await select('کارشناس ردیف 2','کارشناس نمونه');input('مقدار سهم ردیف 2 (درصد)','10')
    expect(screen.getByRole('button',{name:'ثبت نهایی'})).toBeDisabled()
    expect(screen.getByText(/برای هر دریافت‌کننده فقط یک ردیف سهم/)).toBeVisible()
    expect(api.post).not.toHaveBeenCalled()
})

test('records an independent cash inflow with a separate document kind',async()=>{
    show();fireEvent.click(await screen.findByRole('button',{name:'ثبت ورودی مالی'}))
    input('شرح','ورودی خدمات دفتر');input('دستهٔ ورودی','خدمات');input('مبلغ (تومان)','1500.50')
    fireEvent.click(screen.getByRole('button',{name:'ثبت نهایی'}))
    await waitFor(()=>expect(api.post).toHaveBeenCalledWith('workflows/office-accounting/',expect.objectContaining({kind:'income',amount:'1500.50',category:'خدمات'})))
})

test('selecting an expert uses the server agreement automatically and sends its version',async()=>{
    const get=(api.get as jest.Mock).getMockImplementation()!
    ;(api.get as jest.Mock).mockImplementation(async(...args)=>{const r=await get(...args);if(r.data.data.experts)r.data.data.experts[0].commission_offer={percent:'40.1234',version:'a:8',source:'agreement'};return r})
    show();fireEvent.click(await screen.findByRole('button',{name:'ثبت کمیسیون'}))
    input('شرح','کمیسیون با توافق');input('نام مالک / فروشنده','مالک');input('موبایل مالک / فروشنده','09120000011');input('کمیسیون مالک / فروشنده (تومان)','1000000')
    await select('کارشناس پرونده','کارشناس نمونه')
    expect(screen.getByLabelText('سهم طبق توافق دفتر (درصد)')).toHaveValue('40.1234')
    expect(screen.getByLabelText('سهم طبق توافق دفتر (درصد)')).toHaveAttribute('readonly')
    fireEvent.click(screen.getByRole('button',{name:'ثبت نهایی'}))
    await waitFor(()=>expect(api.post).toHaveBeenCalledWith('workflows/office-accounting/',expect.objectContaining({allocations:[{kind:'expert',beneficiary_id:3,mode:'agreement',value:'40.1234',agreement_version:'a:8'}]})))
})

test('manager deducts an earned share into the office with a recorded reason',async()=>{
    const get=(api.get as jest.Mock).getMockImplementation()!
    ;(api.get as jest.Mock).mockImplementation(async(...args)=>{const r=await get(...args);if(r.data.data.results&&r.data.data.results[0]?.owner)r.data.data.results[0]={...commission,allocations:[{key:'expert:3',kind:'expert',beneficiary_id:3,name:'کارشناس نمونه',amount:'1200',earned:'400',paid:'100',balance:'300',can_settle:true}]};return r})
    show();fireEvent.click(await screen.findByRole('button',{name:'جزئیات و گردش‌ها'}))
    fireEvent.click(screen.getByRole('button',{name:'کسر و انتقال از این سهم'}))
    input('مبلغ (تومان)','50');input('علت کسر و انتقال','اصلاح سهم خدمات')
    fireEvent.click(screen.getByRole('button',{name:'ثبت نهایی'}))
    await waitFor(()=>expect(api.post).toHaveBeenCalledWith('workflows/office-accounting/31/transfer/',expect.objectContaining({source_key:'expert:3',target_kind:'office',amount:'50',reason:'اصلاح سهم خدمات'})))
})
