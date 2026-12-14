import '@testing-library/jest-dom'
import {act,render,screen,fireEvent,waitFor,within} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import ChatPage from './ChatPage'
import {CurrentUserContext} from '../../Core/CurrentUser'
import {DataProvider} from '../../Core/DataProvider'
import {useRealtime} from '../../Core/RealtimeContext'
jest.mock('../../Core/DataProvider',()=>({DataProvider:{get:jest.fn(),post:jest.fn(),delete:jest.fn()}}))
jest.mock('../../Core/RealtimeContext',()=>({useRealtime:jest.fn()}))
const chat={id:1,peer:{id:2,full_name:'مخاطب آزمایشی',role:'expert'},properties:[{id:20,kind:'file',title:'آپارتمان نمونه'}],unread_count:2,updated_at:'2026-11-21T10:00:00Z'}
const call=jest.fn(),reload=jest.fn().mockResolvedValue(undefined)
beforeEach(()=>{jest.clearAllMocks();Element.prototype.scrollIntoView=jest.fn();(useRealtime as jest.Mock).mockReturnValue({connected:true,conversations:[chat],reload,send:jest.fn(),startCall:call,error:'',lastEvent:null});(DataProvider.get as jest.Mock).mockImplementation(async path=>({data:path.includes('messages')?{results:[],has_more:false}:chat}));(DataProvider.post as jest.Mock).mockResolvedValue({data:{id:9,conversation:1,sender:1,body:'پیام آزمایشی',created_at:'2026-11-21T10:01:00Z'}})})
function show(){render(<CurrentUserContext.Provider value={{user:{id:1,role:'agency'} as any,setUser:jest.fn()}}><MemoryRouter initialEntries={['/chats?conversation=1']}><ChatPage/></MemoryRouter></CurrentUserContext.Provider>)}
test('redesigned thread preserves message sending and property detail links',async()=>{show();const input=await screen.findByRole('textbox',{name:'متن پیام'});fireEvent.change(input,{target:{value:'پیام آزمایشی'}});fireEvent.click(screen.getByRole('button',{name:'ارسال پیام'}));await waitFor(()=>expect(DataProvider.post).toHaveBeenCalledWith('chats/1/messages/',{data:{body:'پیام آزمایشی'}}));expect(await screen.findByText('پیام آزمایشی')).toBeInTheDocument();expect(screen.getAllByRole('link',{name:/آپارتمان نمونه/})[0]).toHaveAttribute('href','/files?demo=0&detail=20')})
test('quick reply fills the composer without sending and calls retain realtime integration',async()=>{show();await screen.findByRole('textbox',{name:'متن پیام'});fireEvent.click(screen.getByRole('button',{name:'برای بازدید هماهنگ کنیم؟'}));expect(screen.getByRole('textbox',{name:'متن پیام'})).toHaveValue('برای بازدید هماهنگ کنیم؟');expect(DataProvider.post).not.toHaveBeenCalled();fireEvent.click(screen.getAllByRole('button',{name:'تماس صوتی',exact:true})[0]);expect(call).toHaveBeenCalledWith(chat)})
test('failed send preserves the message draft',async()=>{(DataProvider.post as jest.Mock).mockRejectedValue(Error('ارسال ناموفق'));show();const input=await screen.findByRole('textbox',{name:'متن پیام'});fireEvent.change(input,{target:{value:'متن حفظ شود'}});fireEvent.click(screen.getByRole('button',{name:'ارسال پیام'}));await screen.findByText('ارسال ناموفق');expect(input).toHaveValue('متن حفظ شود')})

test('a chat photo renders inline using its API URL even if a legacy message points to the panel route', async () => {
    (DataProvider.get as jest.Mock).mockImplementation(async path => ({data: path.includes('messages') ? {
        has_more:false, results:[{
            id:9, conversation:1, sender:1, body:'', attachment:'/panel/chats/1/messages/9/attachment/',
            attachment_kind:'file', attachment_type:'image', created_at:'2026-11-21T10:01:00Z',
        }],
    } : chat}))
    show()
    const preview = await screen.findByRole('img', {name:'عکس پیوست گفتگو'})
    expect(preview.getAttribute('src')).toMatch(/\/api\/panel\/chats\/1\/messages\/9\/attachment\/$/)
    fireEvent.click(screen.getByRole('button', {name:'باز کردن عکس گفتگو'}))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name:'بستن عکس'}))
})

test('new calls select a saved private contact and retain call integration',async()=>{
 (DataProvider.get as jest.Mock).mockImplementation(async path=>({data:path==='chats/contacts/'?[chat.peer]:path.includes('messages')?{results:[],has_more:false}:chat}))
 ;(DataProvider.post as jest.Mock).mockResolvedValue({data:chat})
 show();await screen.findByRole('textbox',{name:'متن پیام'})
 fireEvent.click(screen.getByRole('button',{name:'تماس جدید',exact:true}))
 fireEvent.click(await screen.findByRole('button',{name:chat.peer.full_name,exact:true}))
 await waitFor(()=>expect(call).toHaveBeenCalledWith(chat))
 expect(DataProvider.post).toHaveBeenCalledWith('chats/',{data:{user_id:chat.peer.id}})
 await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
})

const ownMessage={id:9,conversation:1,sender:1,sender_name:'من',body:'پیام قابل مدیریت',attachment_kind:'file',created_at:'2026-11-21T10:01:00Z'}
const peerMessage={id:10,conversation:1,sender:2,sender_name:'مخاطب',body:'پیام مخاطب',attachment_kind:'file',created_at:'2026-11-21T10:02:00Z',read_at:'2026-11-21T10:03:00Z'}
function showMessageActions(rows:any[]=[ownMessage,peerMessage]){
 (DataProvider.get as jest.Mock).mockImplementation(async path=>({data:path.includes('messages')?{results:rows,has_more:false}:chat}))
 show()
}
function openOwnMenu(){fireEvent.contextMenu(screen.getByRole('group',{name:'پیام شما',exact:true}),{clientX:120,clientY:180})}
function touch(element:HTMLElement,type:string,x=120,y=180){
 const event=new MouseEvent(type,{bubbles:true,cancelable:true,clientX:x,clientY:y})
 Object.defineProperties(event,{pointerType:{value:'touch'},pointerId:{value:1},isPrimary:{value:true}})
 fireEvent(element,event)
}
test('message context menu replaces permanent icons and closing it does not delete',async()=>{
 showMessageActions();await screen.findByText(ownMessage.body)
 expect(screen.queryByRole('button',{name:'حذف پیام',exact:true})).toBeNull()
 expect(screen.queryByRole('button',{name:'گزینه‌های پیام',exact:true})).toBeNull()
 openOwnMenu()
 const menu=await screen.findByRole('menu',{name:'گزینه‌های پیام'})
 expect(within(menu).getByRole('menuitem',{name:'حذف پیام',exact:true})).toBeVisible()
 fireEvent.keyDown(menu,{key:'Escape'})
 await waitFor(()=>expect(screen.queryByRole('menu')).toBeNull())
 expect(DataProvider.delete).not.toHaveBeenCalled()
 expect(screen.getByText(ownMessage.body)).toBeVisible()
})
test('deleting from the menu targets only the own message and prevents duplicate requests',async()=>{
 let finish!:(value:unknown)=>void
 ;(DataProvider.delete as jest.Mock).mockImplementation(()=>new Promise(resolve=>{finish=resolve}))
 showMessageActions();await screen.findByText(ownMessage.body)
 openOwnMenu()
 const action=await screen.findByRole('menuitem',{name:'حذف پیام',exact:true})
 fireEvent.click(action);fireEvent.click(action)
 expect(DataProvider.delete).toHaveBeenCalledTimes(1)
 expect(DataProvider.delete).toHaveBeenCalledWith('chats/1/messages/9/')
 expect(screen.getByRole('group',{name:'پیام شما',exact:true})).toHaveAttribute('aria-busy','true')
 await act(async()=>{finish({data:{}})})
 expect(await screen.findByText('این پیام حذف شده است')).toBeVisible()
 expect(screen.getByText(peerMessage.body)).toBeVisible()
 await waitFor(()=>expect(screen.queryByRole('menu')).toBeNull())
 expect(screen.queryByRole('button',{name:'گزینه‌های پیام',exact:true})).toBeNull()
})
test('failed deletion keeps the message available and permits retry from the menu',async()=>{
 (DataProvider.delete as jest.Mock).mockRejectedValueOnce(Error('حذف انجام نشد')).mockResolvedValueOnce({data:{}})
 showMessageActions();await screen.findByText(ownMessage.body)
 openOwnMenu()
 fireEvent.click(await screen.findByRole('menuitem',{name:'حذف پیام',exact:true}))
 expect(await screen.findByRole('alert')).toHaveTextContent('حذف انجام نشد')
 expect(screen.getByText(ownMessage.body)).toBeVisible()
 await waitFor(()=>expect(screen.getByRole('group',{name:'پیام شما',exact:true})).not.toHaveAttribute('aria-busy'))
 openOwnMenu()
 fireEvent.click(await screen.findByRole('menuitem',{name:'حذف پیام',exact:true}))
 expect(await screen.findByText('این پیام حذف شده است')).toBeVisible()
 expect(DataProvider.delete).toHaveBeenCalledTimes(2)
})
test('peer messages and deleted own messages do not offer message actions',async()=>{
 showMessageActions([{...ownMessage,deleted_at:'2026-11-21T10:03:00Z',body:''},peerMessage])
 await screen.findByText('این پیام حذف شده است')
 expect(screen.queryByRole('button',{name:'گزینه‌های پیام',exact:true})).toBeNull()
 for(const group of screen.getAllByRole('group',{name:/پیام (شما|مخاطب)/}))fireEvent.contextMenu(group,{clientX:120,clientY:180})
 expect(screen.queryByRole('menuitem',{name:'حذف پیام',exact:true})).toBeNull()
})

test('keyboard users can open message options without a visible icon',async()=>{
 showMessageActions();await screen.findByText(ownMessage.body)
 const bubble=screen.getByRole('group',{name:'پیام شما',exact:true})
 expect(bubble).toHaveAttribute('tabindex','0')
 for(const keys of [{key:'Enter'},{key:'ContextMenu'},{key:'F10',shiftKey:true}]){
  fireEvent.keyDown(bubble,keys)
  const menu=await screen.findByRole('menu',{name:'گزینه‌های پیام'})
  expect(within(menu).getByRole('menuitem',{name:'حذف پیام',exact:true})).toBeVisible()
  fireEvent.keyDown(menu,{key:'Escape'})
  await waitFor(()=>expect(screen.queryByRole('menu')).toBeNull())
 }
 expect(DataProvider.delete).not.toHaveBeenCalled()
})
test('a short mobile tap opens options without waiting or triggering deletion',async()=>{
 showMessageActions();await screen.findByText(ownMessage.body)
 const bubble=screen.getByRole('group',{name:'پیام شما',exact:true})
 jest.useFakeTimers()
 try{
  touch(bubble,'pointerdown')
  act(()=>{jest.advanceTimersByTime(50)})
  fireEvent.contextMenu(bubble,{clientX:120,clientY:180})
  expect(screen.queryByRole('menu')).toBeNull()
  touch(bubble,'pointerup')
  expect(screen.getByRole('menu',{name:'گزینه‌های پیام'})).toBeInTheDocument()
  fireEvent.click(screen.getByRole('menuitem',{name:'حذف پیام',exact:true}),{clientX:120,clientY:180,detail:1})
  expect(screen.getByRole('menu',{name:'گزینه‌های پیام'})).toBeInTheDocument()
  expect(DataProvider.delete).not.toHaveBeenCalled()
 }finally{jest.useRealTimers()}
})
test('scroll movement and pointer cancellation never open message options',async()=>{
 showMessageActions();await screen.findByText(ownMessage.body)
 const bubble=screen.getByRole('group',{name:'پیام شما',exact:true})
 jest.useFakeTimers()
 try{
  touch(bubble,'pointerdown');touch(bubble,'pointermove',120,210)
  act(()=>{jest.advanceTimersByTime(600)});touch(bubble,'pointerup',120,210)
  expect(screen.queryByRole('menu')).toBeNull()
  touch(bubble,'pointerdown');touch(bubble,'pointercancel')
  act(()=>{jest.advanceTimersByTime(600)});touch(bubble,'pointerup')
  expect(screen.queryByRole('menu')).toBeNull()
  expect(DataProvider.delete).not.toHaveBeenCalled()
 }finally{jest.useRealTimers()}
})

test('desktop and laptop left clicks do not open options while right click does',async()=>{
 showMessageActions();await screen.findByText(ownMessage.body)
 const bubble=screen.getByRole('group',{name:'پیام شما',exact:true})
 const down=new MouseEvent('pointerdown',{bubbles:true,clientX:120,clientY:180})
 Object.defineProperties(down,{pointerType:{value:'mouse'},pointerId:{value:1},isPrimary:{value:true}})
 fireEvent(bubble,down);touch(bubble,'pointerup');fireEvent.click(bubble)
 expect(screen.queryByRole('menu')).toBeNull()
 openOwnMenu()
 expect(await screen.findByRole('menu',{name:'گزینه‌های پیام'})).toBeVisible()
 expect(DataProvider.delete).not.toHaveBeenCalled()
})
test('tapping an attachment opens its preview without opening the message menu',async()=>{
 showMessageActions([{...ownMessage,attachment:'/api/panel/chats/1/messages/9/attachment/',attachment_type:'image'}])
 const preview=await screen.findByRole('button',{name:'باز کردن عکس گفتگو'})
 touch(preview,'pointerdown');touch(preview,'pointerup');fireEvent.click(preview)
 expect(await screen.findByRole('dialog')).toBeVisible()
 expect(screen.queryByRole('menu')).toBeNull()
 expect(DataProvider.delete).not.toHaveBeenCalled()
})

test('copying from the message menu preserves the message and never deletes it',async()=>{
 const copy=jest.fn().mockResolvedValue(undefined)
 Object.defineProperty(navigator,'clipboard',{value:{writeText:copy},configurable:true})
 showMessageActions();await screen.findByText(ownMessage.body);openOwnMenu()
 fireEvent.click(await screen.findByRole('menuitem',{name:'کپی متن',exact:true}))
 expect(copy).toHaveBeenCalledWith(ownMessage.body)
 expect(await screen.findByText('متن پیام کپی شد')).toBeVisible()
 expect(screen.getByText(ownMessage.body)).toBeVisible()
 expect(DataProvider.delete).not.toHaveBeenCalled()
})
