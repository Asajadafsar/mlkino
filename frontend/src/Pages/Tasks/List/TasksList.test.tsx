import '@testing-library/jest-dom'
import {render,screen,fireEvent,waitFor,within} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import {TasksList} from './TasksList'
import {DataProvider} from '../../../Core/DataProvider'
import {CurrentUserContext} from '../../../Core/CurrentUser'
import {BoardTask,filterBoard,weekStart} from './taskBoardData'
jest.mock('../../../Core/DataProvider',()=>({DataProvider:{get:jest.fn(),patch:jest.fn(),delete:jest.fn()}}))
const task:BoardTask={id:7,title:'هماهنگی بازدید',description:'تماس با متقاضی',status:'pending',due_date:'2099-01-01',created_at:'2026-11-21',updated_at:'2026-11-21',created_by:'مدیر',created_by_id:1,assignments:[{id:1,assignee:1,full_name:'کارشناس',status:'pending',completed_at:null}]}
function show(path='/tasks'){render(<CurrentUserContext.Provider value={{user:{role:'superadmin'} as any,setUser:jest.fn()}}><MemoryRouter initialEntries={[path]}><TasksList/></MemoryRouter></CurrentUserContext.Provider>)}
beforeEach(()=>{localStorage.clear();jest.clearAllMocks();(DataProvider.get as jest.Mock).mockImplementation(async(path:string)=>({data:{results:path.startsWith('tasks/')?[task]:[],total_results:path.startsWith('tasks/')?1:0}}));(DataProvider.patch as jest.Mock).mockResolvedValue({data:{}})})
test.each(['/tasks','/tasks?demo=1'])('board reads actual tasks and changes status on backend at %s',async(path)=>{
 show(path);const article=await screen.findByRole('article');expect(article).toHaveTextContent(task.title)
 expect(DataProvider.get).toHaveBeenCalledWith('tasks/?period=all&page=1&page_size=100')
 expect(DataProvider.get).toHaveBeenCalledWith('reminders/?is_done=false&page_size=100')
 fireEvent.click(within(article).getByRole('button',{name:'جزئیات '+task.title}));expect(screen.getByRole('dialog')).toHaveTextContent(task.description)
 fireEvent.mouseDown(screen.getByRole('combobox',{name:'تغییر وضعیت'}));fireEvent.click(await screen.findByRole('option',{name:'انجام شده'}))
 await waitFor(()=>expect(DataProvider.patch).toHaveBeenCalledWith('dashboard/tasks/7/toggle/',{data:{status:'done'}}))
 expect(screen.queryByRole('button',{name:/نمونه/})).toBeNull()
})
test('failed backend displays no sample tasks or reminders',async()=>{
 ;(DataProvider.get as jest.Mock).mockRejectedValue(Error('خطای وظایف'));show('/tasks?demo=1')
 expect(await screen.findByText('خطای وظایف')).toBeInTheDocument();expect(screen.queryAllByRole('article')).toHaveLength(0)
 expect(screen.getByText('دریافت یادآوری‌ها ناموفق بود.')).toBeInTheDocument()
})
test('week and date filters use Saturday boundaries with status and assignee',()=>{
 expect(weekStart('2026-11-21')).toBe('2026-11-21')
 const current={...task,due_date:'2026-11-21'}
 expect(filterBoard([current],{period:'today',status:'pending',assignee:'1'},'2026-11-21')).toEqual([current])
 expect(filterBoard([current],{period:'upcoming'},'2026-11-21')).toEqual([])
})

test('a creator can delete a completed task from its details and the board updates', async () => {
 const owned={...task,status:'done',can_delete:true}
 ;(DataProvider.get as jest.Mock).mockImplementation(async(path:string)=>({data:{results:path.startsWith('tasks/')?[owned]:[],total_results:path.startsWith('tasks/')?1:0}}))
 ;(DataProvider.delete as jest.Mock).mockResolvedValue({data:{deleted_id:task.id}})
 show();const article=await screen.findByRole('article')
 fireEvent.click(within(article).getByRole('button',{name:'جزئیات '+task.title}))
 fireEvent.click(screen.getByRole('button',{name:'حذف وظیفه'}))
 fireEvent.click(screen.getByRole('button',{name:'تأیید حذف'}))
 await screen.findByText('وظیفه حذف شد.')
 expect(DataProvider.delete).toHaveBeenCalledWith('tasks/7/')
 expect(screen.queryAllByRole('article')).toHaveLength(0)
})
