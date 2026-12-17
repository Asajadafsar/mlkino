import React, {useContext} from 'react'
import {Alert} from '@mui/material'
import {CurrentUserContext} from '../../../Core/CurrentUser'
import {RecordFormPage} from '../../../Components/PropertyRecordForm/RecordFormPage'

export function RequestCreate({data, setData}: {data: any; setData: React.Dispatch<React.SetStateAction<any>>}) {
    const selfService = useContext(CurrentUserContext).user.role === 'user'
    return <RecordFormPage mode="request" property={data} setProperty={setData}
        notice={selfService && <Alert severity="info">درخواست شما برای بررسی ثبت می‌شود و وضعیت آن در فهرست درخواست‌ها قابل مشاهده است.</Alert>}/>
}
