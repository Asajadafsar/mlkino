import type {ReactNode} from 'react'
import {Box, Chip, Paper, Stack, Typography} from '@mui/material'
import {ApartmentRounded, ImageOutlined, LocationOnOutlined, VerifiedOutlined} from '@mui/icons-material'

export const statusLabels: Record<string, string> = {
    draft: 'پیش‌نویس', submitting: 'در حال ارسال', submit_unknown: 'نیازمند بررسی ثبت در دیوار',
    payment_due: 'در انتظار پرداخت', paying: 'در حال ثبت پرداخت', payment_unknown: 'نیازمند بررسی پرداخت',
    review: 'در صف بررسی دیوار', published: 'منتشر شده', needs_edit: 'نیازمند اصلاح در دیوار',
    edit_rejected: 'منتشر شده؛ ویرایش اخیر رد شد', rejected: 'رد شده', deleted: 'حذف شده',
    payment_refunded: 'مبلغ پرداخت مسترد شد', retired: 'منقضی یا غیرفعال', unknown: 'وضعیت جدید در دیوار',
}

export function ListingStatus({status}: {status: string}) {
    const color = ['published', 'edit_rejected'].includes(status) ? 'success'
        : ['payment_due', 'payment_unknown', 'submit_unknown', 'needs_edit'].includes(status) ? 'warning'
        : ['rejected', 'deleted'].includes(status) ? 'error' : status === 'draft' ? 'default' : 'primary'
    return <Chip className="divarkoob-status" size="small" color={color} variant="outlined" label={statusLabels[status] || statusLabels.unknown}/>
}

export function EditorSection({icon, title, description, action, children}: {
    icon: ReactNode; title: string; description: string; action?: ReactNode; children: ReactNode
}) {
    return <Paper variant="outlined" className="divarkoob-section">
        <Box className="divarkoob-section-heading">
            <Box className="divarkoob-section-icon" aria-hidden="true">{icon}</Box>
            <Box className="divarkoob-heading-copy"><Typography component="h3" fontWeight={800}>{title}</Typography><Typography variant="body2" color="text.secondary">{description}</Typography></Box>
            {action && <Box className="divarkoob-heading-action">{action}</Box>}
        </Box>
        <Stack className="divarkoob-section-body" spacing={2.5}>{children}</Stack>
    </Paper>
}

export function AdPreview({title, description, images, facts, kind}: {
    title: string; description: string; images: string[]; facts: Record<string, unknown>; kind: 'file' | 'request'
}) {
    const location = [facts.city, facts.neighborhood].filter(value => typeof value === 'string' && value).join('، ')
    return <Box className="divarkoob-preview">
        <Box className="divarkoob-preview-cover">
            {images[0] ? <Box component="img" src={images[0]} alt="تصویر انتخاب‌شدهٔ آگهی"/> : <Stack alignItems="center" spacing={1}><ImageOutlined sx={{fontSize: 44}}/><Typography variant="body2">بدون تصویر انتخاب‌شده</Typography></Stack>}
            <Chip className="divarkoob-preview-kind" icon={<ApartmentRounded/>} label={kind === 'file' ? 'فایل ملکی' : 'درخواست ملک'} size="small"/>
            {!!images.length && <Chip className="divarkoob-preview-count" label={`${images.length.toLocaleString('fa-IR')} تصویر`} size="small"/>}
        </Box>
        <Stack spacing={2} className="divarkoob-preview-body">
            <Typography component="h3" variant="h6" fontWeight={900}>{title || 'عنوان آگهی شما'}</Typography>
            {location && <Stack direction="row" alignItems="center" gap={.5} color="text.secondary"><LocationOnOutlined fontSize="small"/><Typography variant="body2">{location}</Typography></Stack>}
            <Typography className="divarkoob-preview-copy" variant="body2" color="text.secondary">{description || 'توضیحات آگهی پس از تکمیل اینجا نمایش داده می‌شود.'}</Typography>
            <Box className="divarkoob-preview-note"><VerifiedOutlined fontSize="small"/><Typography variant="caption">پیش‌نمایش محتوا؛ ظاهر نهایی آگهی در دیوار ممکن است متفاوت باشد.</Typography></Box>
        </Stack>
    </Box>
}
