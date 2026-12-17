import React, {useContext} from 'react'
import {CurrentUserContext} from '../../../Core/CurrentUser'
import {OwnersRequestCreate} from '../../OwnersRequest/Create/OwnersRequestCreate'
import {RecordFormPage} from '../../../Components/PropertyRecordForm/RecordFormPage'

export function FilesCreate({data, setData}: {data: any; setData: React.Dispatch<React.SetStateAction<any>>}) {
    const {user} = useContext(CurrentUserContext)
    if (user.role === 'user') return <OwnersRequestCreate data={data} setData={setData}/>
    return <RecordFormPage mode="file" property={data} setProperty={setData}/>
}
