import {Box, Button, IconButton, Paper, Snackbar, Typography} from '@mui/material'
import CloseRounded from '@mui/icons-material/CloseRounded'
import FactCheckOutlined from '@mui/icons-material/FactCheckOutlined'
import TaskAltRounded from '@mui/icons-material/TaskAltRounded'
import InfoOutlined from '@mui/icons-material/InfoOutlined'

export type RoleNotice = {
    id: number; title: string; kind: 'role_application' | 'role_application_review' | 'office_reopening'; body?: string; link?: string
}
export const isRoleNotice = (kind: unknown) => kind === 'role_application' || kind === 'role_application_review' || kind === 'office_reopening'

export default function AccountNoticeToast({notice, close}: {notice?: RoleNotice; close: () => void}) {
    const review = notice?.kind === 'role_application_review' || notice?.kind === 'office_reopening' && notice.title === 'درخواست بازگشایی دفتر'
    const rejected = !review && (notice?.title.includes('رد شد') || notice?.title.includes('اصلاح'))
    const Icon = review ? FactCheckOutlined : rejected ? InfoOutlined : TaskAltRounded
    const color = review ? 'primary' : rejected ? 'warning' : 'success'
    const link = notice?.link
    const internal = typeof link === 'string' && /^\/(profile-review|profile|role-applications)(?:[?#]|$)/.test(link)
    const panelBase = (process.env.PUBLIC_URL || '/panel').replace(/\/$/, '')
    return <Snackbar key={notice?.id} open={Boolean(notice)} autoHideDuration={10000}
        anchorOrigin={{vertical: 'bottom', horizontal: 'left'}} onClose={(_, reason) => {if (reason !== 'clickaway') close()}}>
        <Paper dir="rtl" role="status" elevation={5} sx={{width: 'min(420px, calc(100vw - 32px))', p: 1.75, borderRadius: 3,
            border: '1px solid', borderColor: 'divider', display: 'flex', alignItems: 'start', gap: 1.25}}>
            <Box sx={{p: 0.9, borderRadius: 2, color: color + '.main', bgcolor: 'action.hover', display: 'flex'}}><Icon fontSize="small"/></Box>
            <Box sx={{flex: 1, minWidth: 0}}>
                <Typography fontWeight={850} variant="body2">{notice?.title}</Typography>
                {notice?.body && <Typography sx={{mt: 0.5, maxHeight: 78, overflow: 'auto', overflowWrap: 'anywhere'}}
                    color="text.secondary" variant="body2">{notice.body}</Typography>}
                {internal && <Button component="a" href={panelBase + link} size="small" sx={{mt: 0.5, px: 0}} onClick={close}>
                    {review ? 'بررسی درخواست' : 'مشاهدهٔ جزئیات'}
                </Button>}
            </Box>
            <IconButton size="small" aria-label="بستن اعلان" onClick={close}><CloseRounded fontSize="small"/></IconButton>
        </Paper>
    </Snackbar>
}
