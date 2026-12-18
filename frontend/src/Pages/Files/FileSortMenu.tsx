import {useId, useState} from 'react'
import {Button, ListItemIcon, ListItemText, Menu, MenuItem} from '@mui/material'
import SortRounded from '@mui/icons-material/SortRounded'
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded'
import CheckRounded from '@mui/icons-material/CheckRounded'

const options = [
    {value: '-created_at', label: 'جدیدترین'},
    {value: 'created_at', label: 'قدیمی‌ترین'},
]

export default function FileSortMenu({value, onChange}: {value: string; onChange: (value: string) => void}) {
    const [anchor, setAnchor] = useState<HTMLElement | null>(null)
    const id = useId()
    const selected = options.find(option => option.value === value) || options[0]
    return <>
        <Button id={id} type="button" size="small" variant="text" className="file-sort-control"
            aria-label={'مرتب‌سازی فایل‌ها: ' + selected.label} aria-haspopup="menu"
            aria-expanded={anchor ? true : undefined} aria-controls={anchor ? id + '-menu' : undefined}
            onClick={event => setAnchor(event.currentTarget)}
            startIcon={<SortRounded/>} endIcon={<ExpandMoreRounded/>}
            sx={{color: 'text.secondary', fontWeight: 500, minHeight: 36, px: 1.25, whiteSpace: 'nowrap',
                '& .MuiButton-startIcon svg, & .MuiButton-endIcon svg': {fontSize: 18}}}>
            مرتب‌سازی: {selected.label}
        </Button>
        <Menu id={id + '-menu'} anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}
            anchorOrigin={{vertical: 'bottom', horizontal: 'left'}} transformOrigin={{vertical: 'top', horizontal: 'left'}}
            MenuListProps={{'aria-labelledby': id}}
            PaperProps={{sx: {mt: .5, minWidth: 180, borderRadius: 2, border: '1px solid', borderColor: 'divider', boxShadow: 2}}}>
            {options.map(option => <MenuItem key={option.value} role="menuitemradio" aria-checked={selected.value === option.value}
                selected={selected.value === option.value} onClick={() => {
                    setAnchor(null)
                    if (value !== option.value) onChange(option.value)
                }} sx={{gap: 1, minHeight: 40, fontSize: 13}}>
                <ListItemIcon sx={{minWidth: '20px !important', color: 'primary.main'}}>
                    {selected.value === option.value && <CheckRounded sx={{fontSize: 18}}/>}
                </ListItemIcon>
                <ListItemText primary={option.label} primaryTypographyProps={{fontSize: 13}}/>
            </MenuItem>)}
        </Menu>
    </>
}
