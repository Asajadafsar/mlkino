import {Grid, InputAdornment, Typography} from '@mui/material'
import React from 'react'
import {useRecordFields} from '../PropertyRecordForm/RecordFormScope'

export function GridProducer(props) {
    const {data, count, ...gridProps} = props
    const {field, visible, required, error} = useRecordFields()
    const fieldKey = element => element.props?.name || element.props?.baseName || element.key
    const fields = data.filter(element => element && visible(fieldKey(element)))
    return (
        <Grid container spacing={2} {...gridProps}>
            {fields.map((element, index) => {
                const key = fieldKey(element)
                const override = field(key)
                const original = element.props
                const message = error(key)
                const label = override?.label?.trim() || (override?.required === false && typeof original.label === 'string'
                    ? original.label.replace(' (الزامی)', '') : '')
                const unit = override?.unit?.trim() || (override?.input === 'currency' ? 'تومان' : undefined)
                const input = override?.input
                const isRange = !!original.baseName
                const presentation = override ? {
                    ...(label && original.item ? {item: {...original.item, label}} :
                        label && original.label ? {label: unit && original.options ? `${label} (${unit})` : label} : {}),
                    ...(override.hint && original.label && !original.control && !original.error ? {helperText: override.hint} : {}),
                    ...(isRange && unit ? {unit} : {}),
                    ...(isRange && (input === 'currency' || input === 'number') ? {formatThousands: input === 'currency'} : {}),
                    ...(!isRange && unit && original.name && !original.options ? {endIcon: <InputAdornment position="end">{unit}</InputAdornment>} : {}),
                    ...(input === 'text' || input === 'textarea' ? {
                        multiline: input === 'textarea', minRows: input === 'textarea' ? 3 : undefined,
                    } : {}),
                    ...(!isRange && (input === 'currency' || input === 'number') ? {
                        thousandSeparator: input === 'currency',
                        ...(input === 'currency' ? {wholeNumber: true} : {}),
                        inputProps: {...original.inputProps, inputMode: original.wholeNumber || input === 'currency' ? 'numeric' : 'decimal'},
                    } : {}),
                } : null
                return <Grid item data-record-field={key} xs={count ? 12 / count : 12}
                    sm={key === 'location' ? 12 : count ? 12 / count : 6}
                    md={key === 'location' ? 12 : count ? 12 / count : 4}
                    xl={key === 'location' ? 12 : count ? 12 / count : 3}
                    key={key || index}>
                    {React.cloneElement(element, {...presentation, ...(original.name || original.baseName ? {
                        required: required(key, original.required),
                        ...(message ? {error: true, helperText: message} : {}),
                    } : {})})}
                    {override?.hint && (!original.label || original.control) && <Typography variant="caption" color="text.secondary">
                        {override.hint}
                    </Typography>}
                </Grid>
            })}
        </Grid>
    )
}
