import '@testing-library/jest-dom'
import {fireEvent, render, screen, waitFor} from '@testing-library/react'
import api from '../../Core/Request'
import ProfessionalProfile from './ProfessionalProfile'

jest.mock('../../Core/Request', () => ({__esModule: true, default: {get: jest.fn(), post: jest.fn()}}))

test('office can submit a new logo and edited fields for review', async () => {
    const current = {agency_name: 'دفتر فعلی', occupancy_type: 'owner', logo: '/existing.webp'}
    ;(api.get as jest.Mock).mockResolvedValue({data: {profile: current, history: []}})
    ;(api.post as jest.Mock).mockResolvedValue({data: {status: 'pending'}})
    render(<ProfessionalProfile role="agency"/>)
    const field = await screen.findByRole('textbox', {name: 'نام دفتر'})
    fireEvent.change(field, {target: {value: 'دفتر جدید'}})
    const logo = new File(['image'], 'new-office.webp', {type: 'image/webp'})
    fireEvent.change(screen.getByLabelText('انتخاب لوگوی جدید دفتر'), {target: {files: [logo]}})
    expect(screen.getByText('new-office.webp')).toBeVisible()
    fireEvent.click(screen.getByRole('button', {name: 'ارسال برای تأیید'}))
    expect(await screen.findByText('درخواست برای بررسی سوپرادمین ثبت شد.')).toBeVisible()
    const payload = (api.post as jest.Mock).mock.calls.at(-1)?.[1] as FormData
    expect(payload.get('agency_name')).toBe('دفتر جدید')
    expect(payload.get('logo')).toBe(logo)
    expect(screen.getByAltText('لوگوی فعلی دفتر')).toHaveAttribute('src', '/existing.webp')
})

test('superadmin can approve an office edit from the professional profile queue', async () => {
    const edit = {id: 44, role: 'agency', applicant: 'دفتر نمونه', status: 'pending', changes: {agency_name: 'نام تازه'}, files: {}}
    ;(api.get as jest.Mock).mockResolvedValue({data: {pending: [edit], history: []}})
    render(<ProfessionalProfile role="superadmin" linkedId={44}/>)
    expect(await screen.findByText('نام دفتر — نام تازه')).toBeVisible()
    fireEvent.click(screen.getByRole('button', {name: 'تأیید ویرایش'}))
    await waitFor(() => expect(api.post).toHaveBeenLastCalledWith(expect.stringContaining('/44/decision/'), {decision: 'approve'}))
})
