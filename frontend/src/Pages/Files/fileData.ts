import {DataProvider} from '../../Core/DataProvider'
import {useFavorites} from '../../Core/FavoritesContext'
import type {FileRecord} from './filePresentation'
export async function getFile(id:number){return (await DataProvider.get<FileRecord>(`files/${id}/`)).data}
export async function updateFile(file:FileRecord,patch:Partial<FileRecord>){return (await DataProvider.patch<FileRecord>(`files/${file.id}/`,{data:patch})).data}
export async function archiveFile(file:FileRecord){await DataProvider.post('workflows/archive/',{data:{entity_type:'property',id:file.id,archived:!file.archived}});return {...file,archived:!file.archived,...(!file.archived?{publication_state:'draft'}:{})}}
export async function pinFile(file:FileRecord,pinned:boolean){if(pinned)await DataProvider.post(`workflows/properties/${file.id}/pin/`,{data:{}});else await DataProvider.delete(`workflows/properties/${file.id}/pin/`)}
export async function fileVisits(file:Pick<FileRecord,'id'>){return (await DataProvider.get<{results:any[]}>(`workflows/visits/?property_id=${file.id}&page_size=20`)).data.results}
export function useFileFavorites(){return useFavorites()}
