import '@testing-library/jest-dom'
import {fireEvent, render, screen, within} from '@testing-library/react'
import ChatInbox from './ChatInbox'
import type {Conversation} from './types'

const chats: Conversation[] = [
    {id: 1, peer: {id: 2, full_name: 'علی رضایی', role: 'expert'}, unread_count: 2, updated_at: '2026-12-01T10:00:00Z', properties: [{id: 7, kind: 'file', title: 'آپارتمان سالاریه'}]},
    {id: 2, peer: {id: 3, full_name: 'مریم کریمی', role: 'user'}, unread_count: 0, updated_at: '2026-12-01T09:00:00Z', last_message: {id: 4, conversation: 2, sender: 1, sender_name: 'من', body: 'هماهنگی بازدید', attachment_kind: 'file', created_at: '2026-12-01T09:00:00Z', read_at: '2026-12-01T09:01:00Z'}},
]
const select = jest.fn(), start = jest.fn()
beforeEach(() => jest.clearAllMocks())
function show(conversations = chats) {
    return render(<ChatInbox conversations={conversations} selectedId={2} userId={1} onSelect={select} onNew={start}/>)
}
test('conversation rows retain selection, unread counts, property context and navigation', () => {
    show()
    const row = screen.getByRole('button', {name: 'گفتگو با مریم کریمی'})
    expect(row).toHaveAttribute('aria-current', 'true')
    expect(within(row).getByText('شما: هماهنگی بازدید')).toBeVisible()
    expect(screen.getByLabelText('۲ پیام خوانده‌نشده')).toBeVisible()
    expect(screen.getByText('آپارتمان سالاریه')).toBeVisible()
    fireEvent.click(screen.getByRole('button', {name: 'گفتگو با علی رضایی'}))
    expect(select).toHaveBeenCalledWith(1)
    fireEvent.click(screen.getByRole('button', {name: 'شروع گفتگوی جدید'}))
    expect(start).toHaveBeenCalledTimes(1)
})
test('unread and property tabs filter only the existing personal conversations', () => {
    show()
    fireEvent.click(screen.getByRole('tab', {name: /گفتگوهای خوانده‌نشده/}))
    expect(screen.getByRole('button', {name: 'گفتگو با علی رضایی'})).toBeVisible()
    expect(screen.queryByRole('button', {name: 'گفتگو با مریم کریمی'})).toBeNull()
    fireEvent.click(screen.getByRole('tab', {name: /گفتگوهای مرتبط با ملک/}))
    expect(screen.getByRole('list', {name: 'فهرست گفتگوها'}).querySelectorAll('li')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', {name: 'نمایش همه', exact: true}))
    expect(screen.getByRole('button', {name: 'گفتگو با مریم کریمی'})).toBeVisible()
})
test('search starts closed, preserves its value when collapsed and handles no matches', () => {
    show()
    expect(screen.queryByRole('textbox', {name: 'جستجو در گفتگوها'})).toBeNull()
    fireEvent.click(screen.getByRole('button', {name: 'جستجو در گفتگوها', exact: true}))
    const input = screen.getByRole('textbox', {name: 'جستجو در گفتگوها'})
    fireEvent.change(input, {target: {value: 'كريمي'}})
    expect(screen.queryByRole('button', {name: 'گفتگو با علی رضایی'})).toBeNull()
    expect(screen.getByRole('button', {name: 'گفتگو با مریم کریمی'})).toBeVisible()
    fireEvent.click(screen.getByRole('button', {name: /جستجو در گفتگوها · فعال/}))
    fireEvent.click(screen.getByRole('button', {name: /جستجو در گفتگوها · فعال/}))
    expect(input).toHaveValue('كريمي')
    fireEvent.change(input, {target: {value: 'عبارت ناموجود'}})
    expect(screen.getByRole('heading', {name: 'گفتگویی پیدا نشد'})).toBeVisible()
    fireEvent.click(screen.getByRole('button', {name: 'نمایش همه گفتگوها', exact: true}))
    expect(screen.getByRole('button', {name: 'گفتگو با علی رضایی'})).toBeVisible()
})
test('empty unread state explains the filter instead of claiming no conversations exist', () => {
    show([chats[1]])
    fireEvent.click(screen.getByRole('tab', {name: /گفتگوهای خوانده‌نشده/}))
    expect(screen.getByRole('heading', {name: 'پیام خوانده‌نشده‌ای ندارید'})).toBeVisible()
    expect(screen.queryByRole('button', {name: 'شروع اولین گفتگو'})).toBeNull()
    fireEvent.click(screen.getByRole('button', {name: 'نمایش همه گفتگوها', exact: true}))
    expect(screen.getByRole('button', {name: 'گفتگو با مریم کریمی'})).toBeVisible()
})
test('a genuinely empty inbox starts the existing private conversation flow', () => {
    show([])
    expect(screen.getByRole('heading', {name: 'اولین گفتگوی شما از اینجا شروع می‌شود'})).toBeVisible()
    fireEvent.click(screen.getByRole('button', {name: 'شروع اولین گفتگو'}))
    expect(start).toHaveBeenCalledTimes(1)
})
test('deleted message bodies never appear in previews or search results', () => {
    show([{...chats[1], last_message: {...chats[1].last_message!, body: 'متن حذف‌شده خصوصی', deleted_at: '2026-12-01T10:00:00Z'}}])
    expect(screen.getByText('پیام حذف شده')).toBeVisible()
    expect(screen.queryByText(/متن حذف‌شده خصوصی/)).toBeNull()
    fireEvent.click(screen.getByRole('button', {name: 'جستجو در گفتگوها', exact: true}))
    fireEvent.change(screen.getByRole('textbox', {name: 'جستجو در گفتگوها'}), {target: {value: 'متن حذف‌شده خصوصی'}})
    expect(screen.queryByRole('button', {name: 'گفتگو با مریم کریمی'})).toBeNull()
})
