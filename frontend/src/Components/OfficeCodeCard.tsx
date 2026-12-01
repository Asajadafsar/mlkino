import {useState} from 'react'
import {Button, Paper, Stack, Typography} from '@mui/material'

export function OfficeCodeCard({code}: {code: string}) {
    const [copyStatus, setCopyStatus] = useState('')

    const copyCode = async () => {
        try {
            await navigator.clipboard.writeText(code)
            setCopyStatus('کد دفتر کپی شد.')
        } catch {
            setCopyStatus('کپی خودکار انجام نشد. متن کد را انتخاب و کپی کنید.')
        }
    }

    return <Paper variant="outlined" sx={{p: 2, borderRadius: 3}}>
        <Stack direction={{xs: 'column', sm: 'row'}} gap={1} alignItems={{sm: 'center'}} justifyContent="space-between">
            <Stack gap={0.5} minWidth={0}>
                <Typography fontWeight={700}>کد دفتر املاک</Typography>
                <Typography component="bdi" dir="ltr" sx={{textAlign: 'start', overflowWrap: 'anywhere', userSelect: 'all'}}>
                    {code}
                </Typography>
            </Stack>
            <Button type="button" variant="outlined" onClick={copyCode}>کپی کد دفتر</Button>
        </Stack>
        <Typography role="status" variant="caption">{copyStatus}</Typography>
    </Paper>
}
