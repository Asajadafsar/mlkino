import '@testing-library/jest-dom'
import {render,screen,fireEvent,within,waitFor} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import {Archives} from './ArchiveWorkspace'
import api from '../../Core/Request'
import {ArchiveRow,filterArchives} from './archiveData'
const archiveSamples:ArchiveRow[]=[{id:10432,entity_type:'property',kind:'file',title:'ملک مسکونی کد MK-10432',reason:'تکراری بودن',archived_at:'2026-11-01'},{id:10433,entity_type:'property',kind:'file',title:'فایل دوم',archived_at:'2026-11-02'}]
jest.mock('../../Core/Request',()=>({__esModule:true,default:{get:jest.fn(),post:jest.fn()}}))
function show(path='/archives'){render(<MemoryRouter initialEntries={[path]}><Archives/></MemoryRouter>)}
beforeEach(()=>{localStorage.clear();jest.resetAllMocks();(api.get as jest.Mock).mockResolvedValue({data:{data:{results:[],has_more:false}}})})
test.each(['/archives','/archives?demo=0','/archives?demo=invalid','/archives?demo=1'])('real archives use the API and never seed sample rows at %s',async(path)=>{
 show(path)
 expect(await screen.findByText('رکوردی با این فیلترها پیدا نشد.')).toBeInTheDocument()
 expect(api.get).toHaveBeenCalledWith('workflows/archive/',{params:{page:1,page_size:100}})
 expect(screen.queryAllByRole('article')).toHaveLength(0)
 expect(screen.queryByText('ملک مسکونی کد MK-10432')).not.toBeInTheDocument()
 expect(screen.queryByRole('button',{name:'حذف نمونه'})).not.toBeInTheDocument()
})
test('default archive loads real pages without mixing sample records',async()=>{
 const first={id:71,entity_type:'property',kind:'file',title:'فایل واقعی بایگانی‌شده'}
 const second={id:72,entity_type:'activity',title:'قرارداد واقعی بایگانی‌شده'}
 ;(api.get as jest.Mock).mockResolvedValueOnce({data:{data:{results:[first],has_more:true}}}).mockResolvedValueOnce({data:{data:{results:[second],has_more:false}}})
 show()
 expect(await screen.findByText(first.title)).toBeInTheDocument()
 expect(screen.getByText(second.title)).toBeInTheDocument()
 expect(screen.getAllByRole('article')).toHaveLength(2)
 expect(api.get).toHaveBeenNthCalledWith(2,'workflows/archive/',{params:{page:2,page_size:100}})
 expect(screen.queryByText('ملک مسکونی کد MK-10432')).not.toBeInTheDocument()
})
test('archive API failure never falls back to sample data',async()=>{
 ;(api.get as jest.Mock).mockRejectedValueOnce(Error('دریافت بایگانی انجام نشد'))
 show()
 expect(await screen.findByText('دریافت بایگانی انجام نشد')).toBeInTheDocument()
 expect(screen.queryAllByRole('article')).toHaveLength(0)
 expect(screen.queryByText('ملک مسکونی کد MK-10432')).not.toBeInTheDocument()
})
test('real bulk recovery keeps failures visible and never exposes permanent deletion',async()=>{(api.get as jest.Mock).mockResolvedValue({data:{data:{results:archiveSamples.slice(0,2),has_more:false}}});(api.post as jest.Mock).mockImplementation((_,payload)=>payload.id===10432?Promise.resolve({}):Promise.reject(Error('عدم دسترسی')));show('/archives?demo=0');await screen.findByText('ملک مسکونی کد MK-10432');fireEvent.click(screen.getByRole('checkbox',{name:'انتخاب همه رکوردهای صفحه'}));fireEvent.click(screen.getByRole('button',{name:'بازیابی گروهی'}));fireEvent.click(screen.getByRole('button',{name:'تأیید'}));await screen.findByText(/عدم دسترسی/);await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull());expect(screen.getAllByRole('article')).toHaveLength(1);expect(api.post).toHaveBeenCalledWith('workflows/archive/',{entity_type:'property',id:10432,archived:false});expect(screen.queryByRole('button',{name:/حذف نمونه/})).toBeNull()})
test('filtering combines category, archive date and recorded reason',()=>{expect(filterArchives(archiveSamples,{category:'files',reason:'تکراری بودن'})).toHaveLength(1);expect(filterArchives(archiveSamples,{from:'2026-11-01',to:'2026-11-30'})).toHaveLength(2)})
