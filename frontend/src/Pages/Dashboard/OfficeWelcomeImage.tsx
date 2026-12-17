import {useEffect, useState} from 'react'
import {Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Typography} from '@mui/material'
import ImageOutlined from '@mui/icons-material/ImageOutlined'
import {ACCOUNTS_URL} from '../../Core/APP_URL'
import {apiErrorMessage} from '../../Core/ApiError'
import api from '../../Core/Request'

export default function OfficeWelcomeImage({current, fallback, onChange, onHero = true, compact = false, asset = 'image'}: {current?: string | null; fallback: string; onChange: (image: string | null) => void; onHero?: boolean; compact?: boolean; asset?: 'image' | 'logo'}) {
    const logo = asset === 'logo'
    const url = ACCOUNTS_URL + '/office-dashboard-' + asset + '/'
    const [open, setOpen] = useState(false)
    const [file, setFile] = useState<File>()
    const [preview, setPreview] = useState('')
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [notice, setNotice] = useState('')
    useEffect(() => {
        if (!file) {
            setPreview('')
            return
        }
        const object = URL.createObjectURL(file)
        setPreview(object)
        return () => URL.revokeObjectURL(object)
    }, [file])

    async function save(reset: boolean) {
        if (busy || (!reset && !file)) return
        setBusy(true)
        setError('')
        try {
            const form = new FormData()
            if (file) form.set('image', file)
            const {data} = reset ? await api.delete<{image: null}>(url) : await api.put<{image: string}>(url, form)
            onChange(data.image)
            setFile(undefined)
            setNotice(reset ? 'نمای پیش‌فرض فعال شد.' : logo ? 'لوگوی پیشخوان دفتر به‌روز شد.' : 'تصویر پیشخوان دفتر به‌روز شد.')
        } catch (reason) {
            setError(apiErrorMessage(reason, 'ذخیرهٔ تصویر پیشخوان انجام نشد.'))
        } finally {
            setBusy(false)
        }
    }

    return <>
        <Button size="small" aria-label={logo ? 'تغییر لوگوی پیشخوان دفتر' : 'تغییر تصویر پیشخوان کارشناسان'} startIcon={<ImageOutlined/>} onClick={() => {setError(''); setNotice(''); setFile(undefined); setOpen(true)}}
            variant="outlined" sx={onHero ? {alignSelf: 'start', color: '#fff', bgcolor: '#13315ec9', '&:hover': {bgcolor: '#1e4478'}, borderColor: '#ffffff73'} : {alignSelf: 'start'}}>
            {compact ? (logo ? 'تغییر لوگو' : 'تغییر تصویر') : (logo ? 'تغییر لوگوی پیشخوان دفتر' : 'تغییر تصویر پیشخوان کارشناسان')}
        </Button>
        <Dialog open={open} onClose={() => !busy && setOpen(false)} fullWidth maxWidth="sm">
            <DialogTitle>{logo ? 'لوگوی خوش‌آمدگویی دفتر' : 'تصویر خوش‌آمدگویی دفتر'}</DialogTitle>
            <DialogContent>
                <Stack spacing={2} sx={{pt: 1}}>
                    <Box component="img" src={preview || current || fallback} alt="پیش‌نمایش تصویر پیشخوان"
                        sx={{height: {xs: 140, sm: 175}, width: '100%', objectFit: logo ? 'contain' : 'cover', borderRadius: 2}}/>
                    <Typography variant="body2" color="text.secondary">این {logo ? 'لوگو' : 'تصویر'} در بخش خوش‌آمدگویی پیشخوان مدیر دفتر و کارشناسان فعال همین دفتر نمایش داده می‌شود.</Typography>
                    {error && <Alert severity="error">{error}</Alert>}
                    {notice && <Alert severity="success">{notice}</Alert>}
                    <Button component="label" size="small" variant="outlined" disabled={busy} sx={{alignSelf: 'start'}}>
                        {logo ? 'انتخاب لوگو' : 'انتخاب تصویر'}<input aria-label={logo ? 'فایل لوگوی پیشخوان' : 'فایل تصویر پیشخوان'} hidden type="file" accept="image/png,image/jpeg,image/webp,image/avif" onChange={event => {
                            const selected = event.target.files?.[0]
                            event.target.value = ''
                            if (!selected) return
                            setNotice('')
                            if (selected.size > 5 * 1024 * 1024) {
                                setError('حجم تصویر باید حداکثر ۵ مگابایت باشد.')
                                return
                            }
                            setFile(selected)
                            setError('')
                        }}/>
                    </Button>
                    {file && <Typography variant="caption" sx={{overflowWrap: 'anywhere'}}>{file.name}</Typography>}
                </Stack>
            </DialogContent>
            <DialogActions sx={{flexWrap: 'wrap'}}>
                <Button disabled={busy} onClick={() => setOpen(false)}>بستن</Button>
                {current && <Button disabled={busy} onClick={() => save(true)}>{logo ? 'بازگشت به لوگوی ملکینو' : 'بازگشت به تصویر پیش‌فرض'}</Button>}
                <Button variant="contained" disabled={busy || !file} onClick={() => save(false)}>{logo ? 'ذخیره لوگو' : 'ذخیره تصویر'}</Button>
            </DialogActions>
        </Dialog>
    </>
}
