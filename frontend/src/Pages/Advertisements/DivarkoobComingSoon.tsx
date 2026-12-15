import {Box, Button, Chip, Paper, Stack, Typography} from '@mui/material'
import CampaignOutlinedIcon from '@mui/icons-material/CampaignOutlined'
import {Link} from 'react-router-dom'

export default function DivarkoobComingSoon() {
    return <Paper variant="outlined" sx={{borderRadius: 4, p: {xs: 3, sm: 5}, minHeight: 380, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
        <Stack alignItems="center" textAlign="center" spacing={2.5} sx={{maxWidth: 480}}>
            <Box sx={{display: 'grid', placeItems: 'center', width: 88, height: 88, borderRadius: 5, bgcolor: 'action.hover', color: 'primary.main'}}>
                <CampaignOutlinedIcon sx={{fontSize: 44}}/>
            </Box>
            <Chip label="به‌زودی" color="primary" variant="outlined"/>
            <Typography component="h1" variant="h5" fontWeight={900}>دیوارکوب</Typography>
            <Typography color="text.secondary" sx={{lineHeight: 2}}>
                این بخش در حال آماده‌سازی است و به‌زودی در دسترس شما قرار می‌گیرد.
            </Typography>
            <Button component={Link} to="/dashboard" variant="contained" disableElevation>بازگشت به پیشخوان</Button>
        </Stack>
    </Paper>
}
