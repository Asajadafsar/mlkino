import {useSectionAppearance} from '../../Core/useSectionAppearance'
import {Box, Stack, Typography} from '@mui/material'
import {HeroActions} from './HeroActions'
export function PageHero({title, description, illustration = '/assets/users-3d.webp', action, warm = false}: {title: string; description: string; illustration?: string; action?: React.ReactNode; warm?: boolean}) {
    const copy = useSectionAppearance(title, description, illustration)
    return <Stack className="panel-section-hero"  direction="row" justifyContent="space-between" alignItems="center" gap={2} sx={{position: 'relative', minHeight: {xs: 155, md: 200}, px: {xs: 2.5, md: 4}, py: 3, mb: 3, borderRadius: '20px', overflow: 'hidden', border: '1px solid', borderColor: warm ? '#ffe8c0' : '#dfeafe', background: warm ? 'linear-gradient(115deg,#fff7e9,#fff0d8)' : 'linear-gradient(120deg,#f7faff,#eaf2ff)'}}>
        <Box sx={{position: 'relative', zIndex: 1, minWidth: 0, maxWidth: {xs: action ? '100%' : '75%', md: '65%'}}}><Typography variant="h1" fontWeight={900} fontSize={{xs: 23, md: 32}} sx={{mb: 1, overflowWrap: 'anywhere'}}>{copy.title}</Typography><Typography color="text.secondary" fontSize={{xs: 12, md: 14}} lineHeight={2}>{copy.description}</Typography>{action && <HeroActions className="page-hero-actions">{action}</HeroActions>}</Box>
        <Box component="img" src={copy.image} alt="" sx={{position: 'absolute', right: {xs: -25, md: 25}, top: '50%', transform: 'translateY(-50%)', width: {xs: 180, md: 300}, height: {xs: 180, md: 225}, objectFit: 'contain', opacity: {xs: .12, md: 1}, pointerEvents: 'none'}} />
    </Stack>
}
