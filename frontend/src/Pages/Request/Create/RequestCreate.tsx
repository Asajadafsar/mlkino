import React, {useContext} from 'react'
import {Alert} from '@mui/material'
import {CurrentUserContext} from '../../../Core/CurrentUser'
import {usePanelSettings} from '../../../Core/PanelSettingsContext'
import {RecordFormPage} from '../../../Components/PropertyRecordForm/RecordFormPage'

export function RequestCreate({data, setData}: {data: any; setData: React.Dispatch<React.SetStateAction<any>>}) {
    const selfService = useContext(CurrentUserContext).user.role === 'user'
    const {settings} = usePanelSettings()
    return <RecordFormPage mode="request" property={data} setProperty={setData}
        notice={selfService && <Alert severity="info">{settings.features.assignments !== false ? 'درخواست شما برای بررسی ارجاع می‌شود. وضعیت و مسئول رسیدگی را پس از ثبت در سیستم ارجاع دنبال کنید.' : 'درخواست شما برای بررسی ثبت می‌شود و وضعیت آن در فهرست درخواست‌ها قابل مشاهده است.'}</Alert>}/>
}
