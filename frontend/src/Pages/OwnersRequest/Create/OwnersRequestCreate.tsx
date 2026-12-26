import {type Dispatch, type SetStateAction, useContext, useRef, useState} from 'react'
import {useNavigate} from 'react-router-dom'
import {Alert} from '@mui/material'
import {PropertyRecordForm} from '../../../Components/PropertyRecordForm'
import {recordPayload} from '../../../Components/PropertyRecordForm/payload'
import api from '../../../Core/Request'
import {CurrentUserContext} from '../../../Core/CurrentUser'
import {usePanelSettings} from '../../../Core/PanelSettingsContext'
import {workflowError} from '../../Workflows/workflowClient'

export function OwnersRequestCreate({data,setData}: {data:any;setData:Dispatch<SetStateAction<any>>}) {
    const {user} = useContext(CurrentUserContext), navigate = useNavigate()
    const {settings} = usePanelSettings()
    const [busy,setBusy] = useState(false), [error,setError] = useState(''), [savedId,setSavedId] = useState<number|null>(null), [notice,setNotice] = useState('')
    const pending = useRef(false)
    const property = {...data, ownerName:data.ownerName??[user.first_name,user.last_name].filter(Boolean).join(' '), ownerPhone:data.ownerPhone??user.phone}
    const save = async (draft:boolean) => {
        if(pending.current)return
        if(!data.contractType||!data.propertyType){setError('نوع معامله و نوع ملک را مشخص کنید.');return}
        pending.current=true;setBusy(true);setError('')
        try {
            const payload=recordPayload({...property,requesterType:'owner',publicationStatus:draft?'draft':'pending'})
            const response=savedId?await api.patch(`files/${savedId}/`,payload):await api.post('workflows/owner-submissions/',payload)
            setSavedId(response.data.data.id);setNotice(draft?'پیش‌نویس روی حساب شما ذخیره شد.':'ملک برای بررسی ثبت شد.')
            if(!draft)navigate(settings.features.assignments !== false ? '/assignments' : '/files')
        }catch(reason){setError(workflowError(reason))}finally{pending.current=false;setBusy(false)}
    }
    return <PropertyRecordForm property={property} setProperty={setData} mode="file" resource="files" title="ثبت ملک توسط مالک"
        notice={<><Alert severity="info">اطلاعات خصوصی مالک برای بازدیدکنندگان عمومی نمایش داده نمی‌شود. پیش‌نویس را می‌توانید پیش از ارسال نهایی ذخیره کنید.</Alert>{notice&&<Alert severity="success">{notice}</Alert>}</>}
        submission={{onSubmit:()=>save(false),onDraft:()=>save(true),busy,error,label:'ارسال برای بررسی'}}/>
}
