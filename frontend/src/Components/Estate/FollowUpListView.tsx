import {Fragment} from 'react'
import {Box, Button, IconButton, Stack, TableCell, Tooltip, Typography} from '@mui/material'
import {alpha, useTheme} from '@mui/material/styles'
import EditRounded from '@mui/icons-material/EditRounded'
import MoreVertRounded from '@mui/icons-material/MoreVertRounded'
import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded'
import {CustomTable} from '../Table/CustomTable'
import {createTableHeadCells} from '../Table/CustomTableHead'
import type {ActivityRow} from './EstateActivityList'
import {estateDate} from './estateFormat'
import {FollowUpPriority, FollowUpStatus} from './FollowUpPresentation'

const headCells = [
    ['file_name', 'ملک و پیگیری'], ['full_name', 'مشتری'], ['date', 'زمان پیگیری'], ['status', 'وضعیت'], ['actions', 'عملیات'],
].map(([name, label]) => ({...createTableHeadCells(label, name), sortable: false}))

type Props = {
    rows: ActivityRow[]
    onDetail: (row: ActivityRow) => void
    onEdit?: (row: ActivityRow) => void
    onMenu: (anchor: HTMLElement, row: ActivityRow) => void
}

export function FollowUpListView({rows, onDetail, onEdit, onMenu}: Props) {
    const theme = useTheme()
    const actionStyle = {width: 34, height: 34, borderRadius: '10px', color: 'primary.main', bgcolor: alpha(theme.palette.primary.main, .06), border: '1px solid', borderColor: alpha(theme.palette.primary.main, .12), '&:hover': {bgcolor: alpha(theme.palette.primary.main, .12)}}
    return <Box sx={{minWidth: 0}}>
        <CustomTable title="پیگیری" resource="follow-ups" ariaLabel="فهرست پیگیری‌ها"
            rows={rows.map(row => ({...row, _id: row.id}))} count={rows.length} headCells={headCells}
            loading={false} params={{}} setParams={() => undefined} handleSort={() => undefined} getList={() => undefined}
            noPagination noDelete noEdit
            tableBodyCells={rows.map(row => <Fragment key={row.id}>
                <TableCell sx={{minWidth: 200}}>
                    <Button size="small" onClick={() => onDetail(row)} sx={{p: 0, minWidth: 0, color: 'text.primary', fontWeight: 700, textAlign: 'start', lineHeight: 1.9}}>{row.file_name}</Button>
                    <Typography fontSize={11} color="text.secondary" sx={{mt: .5}}>کارشناس: {row.expert_name || 'تعیین نشده'}</Typography>
                    {row.priority === 'high' && <Box sx={{mt: .75}}><FollowUpPriority priority={row.priority}/></Box>}
                </TableCell>
                <TableCell sx={{minWidth: 130}}><Typography fontSize={13} fontWeight={600}>{row.full_name || 'ثبت نشده'}</Typography>{row.phone_number && <Typography component="a" href={'tel:' + row.phone_number} sx={{fontSize: 12, color: 'text.secondary', textDecoration: 'none'}}><bdi>{row.phone_number}</bdi></Typography>}</TableCell>
                <TableCell sx={{minWidth: 145}}><Typography fontSize={12}>{estateDate(row.date, true)}</Typography></TableCell>
                <TableCell sx={{whiteSpace: 'nowrap'}}><FollowUpStatus status={row.status}/></TableCell>
                <TableCell><Stack direction="row" gap={.5} justifyContent="flex-end">
                    <Tooltip title="مشاهده جزئیات"><IconButton size="small" aria-label={'مشاهده جزئیات ' + row.file_name} sx={actionStyle} onClick={() => onDetail(row)}><ArrowBackRounded fontSize="small"/></IconButton></Tooltip>
                    {onEdit && <Tooltip title="ویرایش پیگیری"><IconButton size="small" aria-label={'ویرایش ' + row.file_name} sx={actionStyle} onClick={() => onEdit(row)}><EditRounded fontSize="small"/></IconButton></Tooltip>}
                    <Tooltip title="عملیات"><IconButton size="small" aria-label={'عملیات ' + row.file_name} sx={actionStyle} onClick={event => onMenu(event.currentTarget, row)}><MoreVertRounded fontSize="small"/></IconButton></Tooltip>
                </Stack></TableCell>
            </Fragment>)}/>
    </Box>
}
