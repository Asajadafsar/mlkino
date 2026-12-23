import {Box, InputAdornment, Paper, Stack, Typography} from '@mui/material'
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded'
import {useId} from 'react'
import {useRecordFields} from '../RecordFormScope'

import {CustomTextField} from '../shared'
import type {StepProps} from '../types'

export function RangeField({
    baseName,
    label,
    unit,
    helperText,
    required = false,
    error = false,
    formatThousands = true,
    property,
    setProperty,
    resource,
}: StepProps & {
    baseName: string
    label: string
    unit?: string
    helperText?: string
    required?: boolean
    error?: boolean
    formatThousands?: boolean
}) {
    const fromValue = (property as Record<string, unknown>)[`${baseName}From`] as number
    const toValue = (property as Record<string, unknown>)[`${baseName}To`] as number
    const fields = useRecordFields()
    const fromError = fields.error(`${baseName}From`)
    const toError = fields.error(`${baseName}To`)
    const hasBoundError = Boolean(fromError || toError)
    const invalid = error || hasBoundError
    const message = fromError || toError || helperText
    const helperId = useId()

    return (
        <Paper className="record-range-field"
            variant="outlined"
            sx={{
                p: 1.5,
                pt: 1.25,
                borderRadius: 2.5,
                borderColor: invalid ? 'error.main' : 'divider',
            }}
        >
            <Typography
                variant="caption"
                color="text.secondary"
                fontWeight={600}
                sx={{display: 'block', mb: 0.75, px: 0.5}}
            >
                {label}
                {unit ? ` (${unit})` : ''}
            </Typography>

            <Stack direction="row" alignItems="center" spacing={1}>
                <Box sx={{flex: 1}} data-record-field={`${baseName}From`}>
                    <CustomTextField
                        name={`${baseName}From`}
                        setData={setProperty}
                        resource={resource}
                        label="از"
                        required={required}
                        error={Boolean(fromError) || (error && !hasBoundError)}
                        inputProps={{'aria-label':`حداقل ${label}${unit?` (${unit})`: ''}`,
                            'aria-describedby': fromError || error ? helperId : undefined}}
                        defaultValue={fromValue}
                        thousandSeparator={formatThousands}
                        wholeNumber
                        endIcon={unit ? <InputAdornment position="end">{unit}</InputAdornment> : undefined}
                    />
                </Box>

                <ArrowBackRoundedIcon
                    sx={{fontSize: 18, color: 'text.disabled', flexShrink: 0}}
                />

                <Box sx={{flex: 1}} data-record-field={`${baseName}To`}>
                    <CustomTextField
                        name={`${baseName}To`}
                        setData={setProperty}
                        resource={resource}
                        label="تا"
                        required={required}
                        error={Boolean(toError) || (error && !hasBoundError)}
                        inputProps={{'aria-label':`حداکثر ${label}${unit?` (${unit})`: ''}`,
                            'aria-describedby': toError || error ? helperId : undefined}}
                        defaultValue={toValue}
                        thousandSeparator={formatThousands}
                        wholeNumber
                        endIcon={unit ? <InputAdornment position="end">{unit}</InputAdornment> : undefined}
                    />
                </Box>
            </Stack>
            {message && <Typography id={helperId} variant="caption" color={invalid ? 'error' : 'text.secondary'}>{message}</Typography>}
        </Paper>
    )
}
