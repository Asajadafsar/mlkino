import {Alert, Avatar, Chip, LinearProgress, Paper, Stack, Typography} from '@mui/material'
import {useEffect, useState} from 'react'
import {useParams} from 'react-router-dom'
import api from '../../Core/Request'

type Profile = {
    name: string; avatar?: string; job_title?: string; experience_years?: number; specialties?: string[]
    city?: string; office_name?: string; active: boolean
}

export default function ExpertPublicProfile() {
    const {id} = useParams()
    const [result, setResult] = useState<{id: string; profile?: Profile; error?: string}>()
    useEffect(() => {
        if (!id) return
        const controller = new AbortController()
        api.get(`expert-profile/${id}/`, {signal: controller.signal}).then(response => {
            if (!controller.signal.aborted) setResult({id, profile: response.data.data})
        }).catch(() => {
            if (!controller.signal.aborted) setResult({id, error: 'پروفایل این کارشناس در دسترس نیست.'})
        })
        return () => controller.abort()
    }, [id])
    if (!result || result.id !== id) return <LinearProgress/>
    if (!result.profile) return <Alert severity="warning">{result.error}</Alert>
    const profile = result.profile
    return <Paper variant="outlined" sx={{p: {xs: 2, sm: 4}, maxWidth: 720}}>
        <Stack gap={2}>
            <Stack direction="row" gap={2} alignItems="center">
                <Avatar src={profile.avatar || undefined} alt="" sx={{width: 64, height: 64}}/>
                <div>
                    <Typography component="h1" variant="h5">{profile.name || 'کارشناس املاک'}</Typography>
                    <Typography color="text.secondary">{profile.job_title || 'کارشناس املاک'}</Typography>
                </div>
            </Stack>
            {profile.office_name && <Typography>دفتر املاک · {profile.office_name}</Typography>}
            {profile.city && <Typography>شهر · {profile.city}</Typography>}
            {profile.experience_years != null && <Typography>سابقه · {profile.experience_years.toLocaleString('fa-IR')} سال</Typography>}
            {!profile.active && <Alert severity="info">این حساب در حال حاضر فعال نیست.</Alert>}
            <Stack direction="row" gap={1} flexWrap="wrap">
                {profile.specialties?.map(specialty => <Chip key={specialty} label={specialty}/>)}
            </Stack>
        </Stack>
    </Paper>
}
