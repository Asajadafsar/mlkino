import '@testing-library/jest-dom'
import {act,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import {WorkflowPage} from './WorkflowPage'
import {PropertyActions} from './PropertyActions'
import {CurrentUserContext} from '../../Core/CurrentUser'
import api from '../../Core/Request'

jest.mock('../../Core/Request',()=>({__esModule:true,default:{get:jest.fn(),post:jest.fn(),patch:jest.fn()}}))
jest.mock('../../Core/FavoritesContext',()=>({useFavorites:()=>({ids:new Set(),loading:false,toggle:jest.fn()})}))
const response=(rows:any[]=[])=>({data:{data:{results:rows,total_results:rows.length}}})
const slot=(changes={})=>({id:5,property_id:2,available:1,active:true,
    starts_at:new Date(Date.now()+86400000).toISOString(),ends_at:new Date(Date.now()+90000000).toISOString(),...changes})
function show(role='expert',path='/visits?property=2',property?:any){
    return render(<CurrentUserContext.Provider value={{user:{id:7,role} as any,setUser:jest.fn()}}>
        <MemoryRouter initialEntries={[path]}>{property?<PropertyActions property={property}/>:<WorkflowPage section="visits"/>}</MemoryRouter>
    </CurrentUserContext.Provider>)
}
const open=()=>fireEvent.click(screen.getByRole('button',{name:'رزرو بازدید'}))
const save=()=>screen.getByRole('button',{name:'ثبت اطلاعات'})
const refresh=()=>screen.getByRole('button',{name:'بازخوانی زمان‌های آزاد'})
beforeEach(()=>{
    jest.clearAllMocks()
    ;(api.get as jest.Mock).mockResolvedValue(response())
    ;(api.post as jest.Mock).mockResolvedValue({data:{data:{id:1}}})
})

test.each(['user','agency','expert'])('no free time prevents %s booking including form submit bypass',async role=>{
    show(role);open()
    await screen.findByText('زمان آزادی ثبت نشده است')
    expect(save()).toBeDisabled()
    fireEvent.submit(save().closest('form')!)
    expect(await screen.findByText('روز و ساعت آزاد کارشناس را از تقویم انتخاب کنید.')).toBeVisible()
    expect(api.post).not.toHaveBeenCalled()
})

test('calendar is disabled while loading and after a failed request, with icon retry',async()=>{
    let reject!:(reason:any)=>void
    ;(api.get as jest.Mock).mockImplementation((path:string)=>path.startsWith('workflows/visit-slots/')?
        new Promise((_,no)=>{reject=no}):Promise.resolve(response()))
    show();open()
    expect(save()).toBeDisabled()
    expect(await screen.findByRole('status')).toHaveTextContent('در حال دریافت')
    expect(refresh()).toBeDisabled()
    await act(async()=>reject(Error('تقویم دریافت نشد')))
    expect(await screen.findByText('تقویم دریافت نشد')).toBeVisible()
    expect(save()).toBeDisabled()
    ;(api.get as jest.Mock).mockImplementation((path:string)=>Promise.resolve(response(path.startsWith('workflows/visit-slots/')?[slot()]:[])))
    fireEvent.click(refresh())
    fireEvent.click(await screen.findByText(/۱ ظرفیت/))
    expect(save()).toBeEnabled()
    expect(screen.queryByText('تقویم دریافت نشد')).not.toBeInTheDocument()
})

test.each([
    {available:0}, {active:false}, {archived:true}, {starts_at:'2020-01-01T10:00:00Z'},
    {starts_at:'invalid'}, {ends_at:'2020-01-01T10:00:00Z'}, {property_id:3},
])('unbookable or foreign-property slot is not selectable: %j',async changes=>{
    ;(api.get as jest.Mock).mockImplementation((path:string)=>Promise.resolve(response(path.startsWith('workflows/visit-slots/')?[slot(changes)]:[])))
    show();open()
    await screen.findByText('زمان آزادی ثبت نشده است')
    expect(save()).toBeDisabled()
    expect(screen.queryByText(/۱ ظرفیت/)).not.toBeInTheDocument()
    expect(api.post).not.toHaveBeenCalled()
})

test('refresh removes a stale selection after archive or capacity change and cannot submit it',async()=>{
    let rows=[slot()]
    ;(api.get as jest.Mock).mockImplementation((path:string)=>Promise.resolve(response(path.startsWith('workflows/visit-slots/')?rows:[])))
    show();open()
    fireEvent.click(await screen.findByText(/۱ ظرفیت/))
    expect(save()).toBeEnabled()
    rows=[]
    fireEvent.click(refresh())
    await screen.findByText('زمان آزادی ثبت نشده است')
    expect(save()).toBeDisabled()
    fireEvent.submit(save().closest('form')!)
    expect(api.post).not.toHaveBeenCalled()
})

test('an expired selection is rechecked on submit even without a render',async()=>{
    const now=Date.now()
    ;(api.get as jest.Mock).mockImplementation((path:string)=>Promise.resolve(response(path.startsWith('workflows/visit-slots/')?[slot()]:[])))
    show();open()
    fireEvent.click(await screen.findByText(/۱ ظرفیت/))
    const clock=jest.spyOn(Date,'now').mockReturnValue(now+2*86400000)
    try {fireEvent.submit(save().closest('form')!);expect(api.post).not.toHaveBeenCalled()}
    finally {clock.mockRestore()}
})

test('a valid selected slot retains the existing booking payload',async()=>{
    ;(api.get as jest.Mock).mockImplementation((path:string)=>Promise.resolve(response(path.startsWith('workflows/visit-slots/')?[slot()]:[])))
    show('user');open()
    expect(save()).toBeDisabled()
    fireEvent.click(await screen.findByText(/۱ ظرفیت/))
    fireEvent.submit(save().closest('form')!)
    await waitFor(()=>expect(api.post).toHaveBeenCalledWith('workflows/visits/',{slot_id:5}))
})

test('failed refresh clears the old selection instead of retaining bookable stale data',async()=>{
    ;(api.get as jest.Mock).mockImplementation((path:string)=>Promise.resolve(response(path.startsWith('workflows/visit-slots/')?[slot()]:[])))
    show();open();fireEvent.click(await screen.findByText(/۱ ظرفیت/))
    ;(api.get as jest.Mock).mockImplementation((path:string)=>path.startsWith('workflows/visit-slots/')?Promise.reject(Error('خطای بازخوانی')):Promise.resolve(response()))
    fireEvent.click(refresh())
    await screen.findByText('خطای بازخوانی')
    expect(save()).toBeDisabled()
    fireEvent.submit(save().closest('form')!)
    expect(api.post).not.toHaveBeenCalled()
})

test('a late calendar response from a closed dialog cannot populate the next booking',async()=>{
    let resolve!:(value:any)=>void
    ;(api.get as jest.Mock).mockImplementation((path:string)=>path.startsWith('workflows/visit-slots/')?
        new Promise(yes=>{resolve=yes}):Promise.resolve(response()))
    show();open()
    fireEvent.click(screen.getByRole('button',{name:'انصراف'}))
    await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    ;(api.get as jest.Mock).mockResolvedValue(response())
    open();await screen.findByText('زمان آزادی ثبت نشده است')
    await act(async()=>resolve(response([slot()])))
    expect(save()).toBeDisabled()
    expect(screen.queryByText(/۱ ظرفیت/)).not.toBeInTheDocument()
})

test.each(['user','agency','expert'])('archived property action blocks %s navigation',role=>{
    show(role,'/',{id:2,archived:true})
    expect(screen.getByRole('link',{name:'رزرو بازدید'})).toHaveAttribute('aria-disabled','true')
    expect(screen.getByText('برای فایل بایگانی‌شده امکان رزرو بازدید وجود ندارد.')).toBeVisible()
})
