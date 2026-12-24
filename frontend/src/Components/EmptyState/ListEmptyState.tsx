import {useId, type ReactNode} from 'react'
import {Box, Typography} from '@mui/material'
import {alpha} from '@mui/material/styles'
import SearchOffRounded from '@mui/icons-material/SearchOffRounded'

export type ListEmptyStateProps = {
    title?: ReactNode
    description?: ReactNode
    action?: ReactNode
    compact?: boolean
}

/** One empty-list presentation for cards, tables and nested panel lists. */
export function ListEmptyState({
    title = 'این فهرست هنوز خالی است',
    description = 'پس از ثبت اطلاعات، موارد این بخش را همین‌جا خواهید دید.',
    action,
    compact = false,
}: ListEmptyStateProps) {
    const titleId = useId()
    return <Box component="section" className="panel-list-empty" role="region" aria-labelledby={titleId}
        sx={theme => ({
            width: '100%', minWidth: 0, gridColumn: '1 / -1', boxSizing: 'border-box',
            display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center',
            gap: compact ? 1 : 1.5, px: {xs: 2, sm: 3}, py: compact ? 3 : {xs: 4, sm: 5},
            border: '1px dashed', borderColor: alpha(theme.palette.primary.main, .18), borderRadius: '18px',
            bgcolor: alpha(theme.palette.primary.main, theme.palette.mode === 'dark' ? .06 : .025),
            color: 'text.primary', overflowWrap: 'anywhere',
        })}>
        <Box aria-hidden="true" sx={theme => ({
            position: 'relative', display: 'grid', placeItems: 'center',
            width: compact ? 68 : 88, height: compact ? 60 : 76, flexShrink: 0, mb: .5,
            '&::before, &::after': {content: '""', position: 'absolute', width: '58%', height: '62%',
                border: '1px solid', borderColor: alpha(theme.palette.primary.main, .16),
                borderRadius: '12px', bgcolor: 'background.paper'},
            '&::before': {transform: 'translate(-8px, -4px) rotate(-12deg)'},
            '&::after': {transform: 'translate(7px, 2px) rotate(9deg)'},
        })}>
            <Box sx={theme => ({position: 'relative', zIndex: 1, display: 'grid', placeItems: 'center',
                width: compact ? 44 : 56, height: compact ? 44 : 56, borderRadius: '16px',
                color: 'primary.main', bgcolor: 'background.paper',
                boxShadow: `0 5px 20px ${alpha(theme.palette.primary.main, .1)}`})}>
                <SearchOffRounded sx={{fontSize: compact ? 26 : 32}}/>
            </Box>
        </Box>
        <Typography id={titleId} component="h3" fontWeight={800} sx={{m: 0, fontSize: compact ? 14 : {xs: 16, sm: 18}, lineHeight: 1.8}}>{title}</Typography>
        {description && <Typography component="p" color="text.secondary" sx={{m: 0, maxWidth: 460, fontSize: compact ? 12 : 13, lineHeight: 2}}>{description}</Typography>}
        {action && <Box sx={{display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: 1, mt: 1, maxWidth: '100%'}}>{action}</Box>}
    </Box>
}
