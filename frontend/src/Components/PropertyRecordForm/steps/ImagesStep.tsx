import {Typography} from '@mui/material'
import {useRecordFields} from '../RecordFormScope'
import {CustomImagesField} from '../shared'
import type {StepProps} from '../types'

export function ImagesStep({property,setProperty}: Pick<StepProps, 'property' | 'setProperty'>) {
    const fields = useRecordFields()
    if (!fields.visible('images')) return null
    const hint = fields.hint('images')
    return <>
        <CustomImagesField name="images" images={property.images} setData={setProperty} label={fields.label('images', 'تصاویر')}/>
        {hint && <Typography variant="caption" color="text.secondary">{hint}</Typography>}
    </>
}
