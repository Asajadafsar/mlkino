import {useId, useState, type ReactNode} from 'react'
import {Button, ListItemIcon, ListItemText, Menu, MenuItem} from '@mui/material'
import GridViewRounded from '@mui/icons-material/GridViewRounded'
import ViewListRounded from '@mui/icons-material/ViewListRounded'
import MapOutlined from '@mui/icons-material/MapOutlined'
import ViewKanbanOutlined from '@mui/icons-material/ViewKanbanOutlined'
import BarChartRounded from '@mui/icons-material/BarChartRounded'
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded'
import CheckRounded from '@mui/icons-material/CheckRounded'
import styles from './filterPanel.module.css'

export type ViewOption = {value: string; label: string; icon?: ReactNode}
export type ViewSelection = {value: string; onChange: (value: string) => void; options?: ViewOption[]}
const defaults: ViewOption[] = [{value: 'card', label: 'نمای کارتی'}, {value: 'list', label: 'نمای لیستی'}]
function icon(value: string) {
    return value === 'list' ? <ViewListRounded/> : value === 'map' ? <MapOutlined/> : value === 'board' ? <ViewKanbanOutlined/> : value === 'chart' ? <BarChartRounded/> : <GridViewRounded/>
}
export function ViewSelector({value, onChange, options = defaults}: ViewSelection) {
    const [anchor, setAnchor] = useState<HTMLElement | null>(null)
    const id = useId(), selected = options.find(option => option.value === value)
    if (options.length < 2) return null
    return <>
        <Button className={styles.viewSelector} variant="outlined" sx={{borderColor: 'divider', color: 'text.primary'}} aria-label="انتخاب نوع نمایش" aria-haspopup="menu"
            aria-expanded={!!anchor} aria-controls={anchor ? id : undefined} onClick={event => setAnchor(event.currentTarget)}
            startIcon={selected?.icon || icon(value)} endIcon={<ExpandMoreRounded/>}>
            {selected?.label || 'نوع نمایش'}
        </Button>
        <Menu id={id} anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}
            MenuListProps={{'aria-label': 'نوع نمایش'}} PaperProps={{sx: {minWidth: 190, mt: .75, borderRadius: '14px', border: '1px solid', borderColor: 'divider'}}}>
            {options.map(option => <MenuItem key={option.value} role="menuitemradio" aria-checked={value === option.value}
                selected={value === option.value} onClick={() => {setAnchor(null); if (option.value !== value) onChange(option.value)}} sx={{gap: 1, fontSize: 13, py: 1.25}}>
                <ListItemIcon sx={{color: value === option.value ? 'primary.main' : 'text.secondary'}}>{option.icon || icon(option.value)}</ListItemIcon>
                <ListItemText primaryTypographyProps={{fontSize: 13}}>{option.label}</ListItemText>
                {value === option.value && <CheckRounded color="primary" sx={{fontSize: 18}}/>}
            </MenuItem>)}
        </Menu>
    </>
}
