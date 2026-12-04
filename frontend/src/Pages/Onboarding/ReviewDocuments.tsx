import {useEffect, useRef, useState} from 'react'
import {Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack} from '@mui/material'
import DescriptionOutlined from '@mui/icons-material/DescriptionOutlined'
import api from '../../Core/Request'
import {SectionTitle} from './ApplicationDesign'
import type {ApplicationDocumentKind, Application} from './workflowTypes'

const labels = {logo: 'لوگوی دفتر', license: 'پروانه کسب', resume: 'فایل رزومه'}
const filenames = {logo: 'office-logo', license: 'business-license', resume: 'resume'}
const extensions: Record<string, string> = {
    'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
    'image/avif': 'avif', 'application/pdf': 'pdf',
}

export default function ReviewDocuments({row}: {row: Application}) {
    const [preview, setPreview] = useState<{label: string; url: string}>()
    const [busy, setBusy] = useState<ApplicationDocumentKind>()
    const [error, setError] = useState('')
    const request = useRef<AbortController>()
    const previewUrl = useRef<string>()
    const documents = row.documents || {}

    useEffect(() => () => {
        request.current?.abort()
        if (previewUrl.current) URL.revokeObjectURL(previewUrl.current)
    }, [])

    const closePreview = () => {
        if (previewUrl.current) URL.revokeObjectURL(previewUrl.current)
        previewUrl.current = undefined
        setPreview(undefined)
    }

    const open = async (kind: ApplicationDocumentKind, endpoint: string) => {
        const controller = new AbortController()
        request.current = controller
        setBusy(kind)
        setError('')
        try {
            const {data} = await api.get<Blob>(endpoint, {responseType: 'blob', signal: controller.signal})
            if (controller.signal.aborted) return
            const extension = extensions[data.type]
            if (!extension || !data.size) throw new Error()
            const url = URL.createObjectURL(data)
            if (data.type.startsWith('image/')) {
                closePreview()
                previewUrl.current = url
                setPreview({label: labels[kind], url})
            } else {
                const link = document.createElement('a')
                link.href = url
                link.download = `${filenames[kind]}.${extension}`
                link.click()
                window.setTimeout(() => URL.revokeObjectURL(url), 1000)
            }
        } catch {
            if (!controller.signal.aborted) setError(`دریافت ${labels[kind]} انجام نشد. دوباره تلاش کنید.`)
        } finally {
            if (!controller.signal.aborted) setBusy(undefined)
        }
    }

    const attachments = (Object.keys(labels) as ApplicationDocumentKind[]).flatMap(kind => {
        const endpoint = documents[kind]
        return endpoint ? [{kind, endpoint}] : []
    })
    return <section className="workflow-documents" aria-label="مدارک درخواست">
        <SectionTitle>مدارک درخواست</SectionTitle>
        {attachments.length ? <Stack direction="row" gap={1} flexWrap="wrap">
            {attachments.map(({kind, endpoint}) => <Button key={kind} type="button" size="small" variant="outlined"
                startIcon={<DescriptionOutlined/>} disabled={Boolean(busy)} onClick={() => open(kind, endpoint)}>
                {busy === kind ? 'در حال دریافت…' : kind === 'resume' ? 'باز کردن فایل رزومه' : `مشاهدهٔ ${labels[kind]}`}
            </Button>)}
        </Stack> : <p>مدرکی برای این درخواست بارگذاری نشده است.</p>}
        {error && <Alert severity="error">{error}</Alert>}
        {preview && <Dialog open onClose={closePreview} fullWidth maxWidth="md">
            <DialogTitle>{preview.label}</DialogTitle>
            <DialogContent>
                <Box component="img" src={preview.url} alt={preview.label}
                    sx={{display: 'block', maxWidth: '100%', maxHeight: '65vh', objectFit: 'contain', mx: 'auto'}}/>
            </DialogContent>
            <DialogActions><Button onClick={closePreview}>بستن</Button></DialogActions>
        </Dialog>}
    </section>
}
