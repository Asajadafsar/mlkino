import {Alert} from '@mui/material'
import {resolveRecordRules} from '../../Core/RecordFormTypes'
import {fieldVisible} from './FieldScope'
import {useContext, useEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction} from 'react'
import {useDispatch} from 'react-redux'
import {useNavigate} from 'react-router-dom'
import {CurrentUserContext} from '../../Core/CurrentUser'
import {usePanelSettings} from '../../Core/PanelSettingsContext'
import {DataProvider} from '../../Core/DataProvider'
import {apiErrorMessage} from '../../Core/ApiError'
import {setUtil} from '../../redux/UtilSlice'
import {PropertyRecordForm, type RecordSubmission} from './PropertyRecordForm'
import {recordRequest} from './payload'
import type {PropertyType} from './types'

export function RecordFormPage({property, setProperty, mode, initialData, notice, tools}: {
    property: PropertyType; setProperty: Dispatch<SetStateAction<PropertyType>>; mode: 'file' | 'request';
    initialData?: PropertyType; notice?: ReactNode; tools?: ReactNode;
}) {
    const {user} = useContext(CurrentUserContext)
    const {settings} = usePanelSettings()
    const dispatch = useDispatch(), navigate = useNavigate()
    const resource = mode === 'file' ? 'files' : 'requests'
    const edit = Boolean(initialData)
    const professionalFile = mode === 'file' && ['agency', 'expert'].includes(user.role)
    const canPublish = user.role === 'agency' || (user.role === 'expert' && user.permissions?.can_publish !== false)
    const publicationRule = resolveRecordRules(settings.recordForms?.config || {}, settings.technicalFields?.config || {},
        mode, property.propertyType).builtins?.publicationStatus
    const publicationVisible = !(publicationRule?.hidden ?? !fieldVisible(settings.fields,
        `file.${property.contractType === 'رهن و اجاره' ? 'rent' : 'sale'}`, 'publicationStatus'))
    useEffect(() => {
        if (!edit && professionalFile && publicationVisible && !property.publicationStatus) {
            setProperty(previous => previous.publicationStatus ? previous : {...previous, publicationStatus: canPublish ? 'published' : 'draft'})
        }
    }, [edit, professionalFile, publicationVisible, property.publicationStatus, canPublish, setProperty])
    const pending = useRef(false)
    const [busy, setBusy] = useState(false)
    const [failure, setFailure] = useState<{values: PropertyType; message: string; fields: Record<string, string>} | null>(null)
    useEffect(() => {
        setFailure(previous => {
            if (!previous) return previous
            const unchanged = (key: string) => Object.is(property[key as keyof PropertyType], previous.values[key as keyof PropertyType])
            const entries = Object.entries(previous.fields)
            if (!entries.length) return Object.keys({...previous.values, ...property}).every(unchanged) ? previous : null
            const remaining = entries.filter(([key]) => unchanged(key))
            if (remaining.length === entries.length) return previous
            return remaining.length ? {...previous, fields: Object.fromEntries(remaining), message: remaining[0][1]} : null
        })
    }, [property])
    const error = failure?.message || ''
    const fieldErrors = failure?.fields
    const changed = !initialData || Object.keys(property).some(key => property[key as keyof PropertyType] !== initialData[key as keyof PropertyType])
    const save = async () => {
        if (pending.current || !changed) return
        pending.current = true
        setBusy(true); setFailure(null)
        try {
            const values = !edit && mode === 'request' && user.role === 'user' ? {...property, publicationStatus: 'pending'} : property
            const params = recordRequest(values)
            const result = await (edit ? DataProvider.patch(`${resource}/${property.id}/`, params)
                : DataProvider.post(`${resource}/`, params))
            dispatch(setUtil({open: true, message: result.message, severity: 'success'}))
            navigate(!edit && mode === 'request' && user.role === 'user' && settings.features.assignments !== false ? '/assignments' : '/' + resource)
        } catch (reason: any) {
            const message = apiErrorMessage(reason, 'ذخیره اطلاعات انجام نشد. دوباره تلاش کنید.')
            const data = reason.response?.data
            const details = data?.errors || data?.data?.errors || data?.data || data
            const fields: Record<string, string> = details && typeof details === 'object' && !Array.isArray(details)
                ? Object.fromEntries(Object.entries(details).flatMap(([key, value]) => {
                    if (['message', 'status', 'statusCode', 'detail', 'error_code', 'code', 'non_field_errors', '__all__'].includes(key)) return []
                    const message = Array.isArray(value) ? value.find(item => typeof item === 'string') : typeof value === 'string' ? value : undefined
                    return message ? [[key, message]] : []
                })) : {}
            setFailure({values: property, message, fields})
        } finally {
            pending.current = false; setBusy(false)
        }
    }
    const submission: RecordSubmission = {onSubmit: save, busy, error, fieldErrors, disabled: !changed,
        label: edit ? 'ذخیره تغییرات' : mode === 'request' && user.role === 'user' ? 'ارسال برای بررسی' : mode === 'file' ? 'ثبت فایل' : 'ثبت درخواست'}
    return <PropertyRecordForm property={property} setProperty={setProperty} mode={mode} resource={resource}
        editMode={edit} submission={submission} notice={<>{notice}{professionalFile && publicationVisible && <Alert severity="info">
            {property.status === 'کنسل شد' ? 'فایل کنسل‌شده در لندینگ نمایش داده نمی‌شود، حتی اگر وضعیت انتشار آن منتشرشده باشد.'
                : property.publicationStatus === 'published' ? 'پس از ذخیره، فایل در لندینگ منتشر می‌شود. وضعیت فعال فایل و انتشار عمومی دو گزینهٔ جدا هستند.'
                : property.publicationStatus === 'pending' ? 'فایل تا تأیید انتشار، در لندینگ نمایش داده نمی‌شود.'
                : 'فایل به‌صورت پیش‌نویس ذخیره می‌شود و در لندینگ نمایش داده نمی‌شود.'}
        </Alert>}</>} tools={tools}/>
}
