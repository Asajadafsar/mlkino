import {useState} from 'react'
import {Alert, Button, Paper, Stack, Typography} from '@mui/material'
import BadgeOutlined from '@mui/icons-material/BadgeOutlined'
import {ACCOUNTS_URL} from '../../Core/APP_URL'
import {apiErrorMessage} from '../../Core/ApiError'
import api from '../../Core/Request'

export default function OfficeNationalCard({image, onChange}: {image?: string | null; onChange: (value: string) => void}) {
    const [file, setFile] = useState<File>()
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState('')
    const [success, setSuccess] = useState(false)

    const submit = async () => {
        if (!file || loading) return
        const data = new FormData()
        data.set('image', file)
        setLoading(true)
        setError('')
        setSuccess(false)
        try {
            const result = await api.put<{image: string}>(ACCOUNTS_URL + '/office-identity-card/', data)
            onChange(result.data.image)
            setFile(undefined)
            setSuccess(true)
        } catch (reason) {
            setError(apiErrorMessage(reason, 'ثبت تصویر کارت ملی انجام نشد.'))
        } finally {
            setLoading(false)
        }
    }

    return <Paper variant="outlined" sx={{p: 2.5, borderRadius: 3}}>
        <Stack spacing={1.5}>
            <Stack direction="row" gap={1} alignItems="center"><BadgeOutlined color="primary"/><Typography component="h2" fontWeight={800}>کارت ملی مدیر دفتر</Typography></Stack>
            <Typography variant="body2" color="text.secondary">تصویر کارت ملی برای بررسی هویت در اختیار شما و سوپرادمین است.</Typography>
            {success && <Alert severity="success">تصویر کارت ملی ذخیره شد.</Alert>}
            {error && <Alert severity="error">{error}</Alert>}
            <Stack direction="row" gap={1} flexWrap="wrap">
                {image && <Button component="a" href={image} target="_blank" rel="noopener noreferrer" size="small">دریافت تصویر فعلی</Button>}
                <Button component="label" variant="outlined" size="small" disabled={loading}>
                    {image ? 'انتخاب تصویر جایگزین' : 'انتخاب تصویر کارت ملی'}
                    <input aria-label="فایل کارت ملی مدیر دفتر" type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={event => {
                        const selected = event.target.files?.[0]
                        event.target.value = ''
                        if (!selected) return
                        setSuccess(false)
                        if (selected.size > 5 * 1024 * 1024) {
                            setError('حجم تصویر باید حداکثر ۵ مگابایت باشد.')
                            return
                        }
                        setError('')
                        setFile(selected)
                    }}/>
                </Button>
                <Button variant="contained" disabled={!file || loading} size="small" onClick={submit}>ذخیره کارت ملی</Button>
            </Stack>
            {file && <Typography variant="caption" sx={{overflowWrap: 'anywhere'}}>{file.name}</Typography>}
        </Stack>
    </Paper>
}
