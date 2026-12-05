import '@testing-library/jest-dom'
import {fireEvent, render, screen, waitFor, within} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import api from '../../Core/Request'
import ProfessionalReviewQueue from './ProfessionalReviewQueue'

jest.mock('../../Core/Request', () => ({__esModule: true, default: {get: jest.fn(), post: jest.fn()}}))

test('an administrator can open a review from a link and reject it with a reason', async () => {
    const row = {id: 44, applicant: 'مدیر دفتر نمونه', role: 'agency', status: 'pending', created_at: '2026-12-05'}
    const detail = {...row, changes: {agency_name: 'نام پیشنهادی دفتر'}, files: {}, reason: '', applicant_profile: {
        id: 8, role: 'agency', name: row.applicant, phone: '09120000000', role_label: 'املاکی', status_label: 'فعال',
        verification_label: 'تأیید شده', national_code: '1234567890', agency_profile: {agency_name: 'دفتر فعلی'},
    }}
    ;(api.get as jest.Mock).mockImplementation((path: string) => Promise.resolve({data: path.endsWith('44/')
        ? detail : {results: [row], has_next: false}}))
    ;(api.post as jest.Mock).mockResolvedValue({data: {status: 'rejected', reason: 'مدرک ناقص است.'}})
    render(<MemoryRouter initialEntries={['/profile-review?change=44']}><ProfessionalReviewQueue/></MemoryRouter>)
    expect(await screen.findByText('نام پیشنهادی دفتر')).toBeVisible()
    expect(screen.getByText('دفتر فعلی')).toBeVisible()
    expect(screen.getByText('1234567890')).toBeVisible()
    fireEvent.click(screen.getByRole('button', {name: 'رد درخواست'}))
    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.getByRole('button', {name: 'ثبت رد و ارسال اعلان'})).toBeDisabled()
    fireEvent.change(dialog.getByRole('textbox', {name: 'علت رد'}), {target: {value: 'مدرک ناقص است.'}})
    fireEvent.click(dialog.getByRole('button', {name: 'ثبت رد و ارسال اعلان'}))
    await waitFor(() => expect(api.post).toHaveBeenCalledWith(expect.stringContaining('/44/decision/'),
        {decision: 'reject', reason: 'مدرک ناقص است.'}))
    expect(await screen.findByText('علت رد: مدرک ناقص است.')).toBeVisible()
})
