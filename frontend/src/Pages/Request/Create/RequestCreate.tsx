import {recordPayload} from '../../../Components/PropertyRecordForm/payload'
import React, {useContext} from 'react'
import {Alert} from '@mui/material'
import {CurrentUserContext} from '../../../Core/CurrentUser'
import {CreatePage} from '../../../Components/Table/CreatePage'
import { PropertyRecordForm } from '../../../Components/PropertyRecordForm'

const resource = 'requests'

export function RequestCreate({
    data,
    setData,
}: {
    data: any
    setData: React.Dispatch<React.SetStateAction<any>>
}) {
    const selfService = useContext(CurrentUserContext).user.role === 'user'
    return (
        <CreatePage
            title={'درخواست جدید'}
            resource={resource + '/'}
            buildRequestData={values => recordPayload(selfService ? {...values, publicationStatus:'pending'} : values)}
            redirect={selfService ? 'assignments' : resource}
            formDetails={data}
            buttonText={selfService ? 'ارسال برای ارجاع' : 'ذخیره'}
        >
            {selfService && <Alert severity="info" sx={{mb: 2}}>درخواست ابتدا برای بررسی وارد سیستم ارجاع می‌شود و پس از پذیرش، مسئول پرونده می‌تواند آن را منتشر کند.</Alert>}
            <PropertyRecordForm mode='request' property={data} setProperty={setData} resource={resource} />
        </CreatePage>
    )
}
