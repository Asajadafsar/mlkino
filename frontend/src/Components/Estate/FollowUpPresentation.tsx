import {Chip, useTheme} from '@mui/material'
import {alpha, type Theme} from '@mui/material/styles'

export const followupTheme = (theme: Theme) => ({
    '--followup-paper': theme.palette.background.paper,
    '--followup-text': theme.palette.text.primary,
    '--followup-muted': theme.palette.text.secondary,
    '--followup-line': theme.palette.divider,
    '--followup-soft': alpha(theme.palette.primary.main, .05),
    '--followup-primary': theme.palette.primary.main,
})

export function FollowUpStatus({status}: {status?: string}) {
    const theme = useTheme()
    const value = status || 'در حال پیگیری'
    const color = value === 'انجام شده' ? 'success' : value === 'نیازمند اقدام' ? 'error' : 'warning'
    return <Chip size="small" variant="outlined" color={color} sx={theme.palette.mode === 'dark' ? {color:theme.palette[color].light,borderColor:alpha(theme.palette[color].light,.6)} : undefined} label={value}/>
}

export function FollowUpPriority({priority}: {priority?: string}) {
    const theme = useTheme()
    const value = priority || 'normal'
    const labels: Record<string, string> = {low: 'کم', normal: 'عادی', high: 'فوری'}
    return <Chip size="small" variant="outlined" color={value === 'high' ? 'error' : 'default'} sx={theme.palette.mode === 'dark' && value === 'high' ? {color:'error.light',borderColor:'error.light'} : undefined} label={'اولویت ' + (labels[value] || value)}/>
}
