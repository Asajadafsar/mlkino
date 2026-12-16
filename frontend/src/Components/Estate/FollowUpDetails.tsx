import {Accordion, AccordionDetails, AccordionSummary, Avatar, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Paper, Stack, Typography, useMediaQuery, useTheme} from '@mui/material'
import {Link} from 'react-router-dom'
import CloseRounded from '@mui/icons-material/CloseRounded'
import CalendarMonthRounded from '@mui/icons-material/CalendarMonthRounded'
import PersonOutlineRounded from '@mui/icons-material/PersonOutlineRounded'
import DescriptionOutlined from '@mui/icons-material/DescriptionOutlined'
import PhoneOutlined from '@mui/icons-material/PhoneOutlined'
import ApartmentRounded from '@mui/icons-material/ApartmentRounded'
import AttachFileRounded from '@mui/icons-material/AttachFileRounded'
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded'
import CheckCircleOutlineRounded from '@mui/icons-material/CheckCircleOutlineRounded'
import {PANEL_URL} from '../../Core/APP_URL'
import type {ActivityRow} from './EstateActivityList'
import {estateDate} from './estateFormat'
import {FollowUpPriority, FollowUpStatus, followupTheme} from './FollowUpPresentation'
import styles from './followUpPresentation.module.css'

const extraLabels: Record<string, string> = {
    property_id: 'شناسه ملک', party_id: 'شناسه مشتری', party_ids: 'شناسه طرف‌های پیگیری', expert_id: 'شناسه کارشناس', office_id: 'شناسه دفتر',
    assignee_id: 'شناسه مسئول', due_at: 'مهلت اقدام', call_result: 'نتیجه تماس', notes: 'یادداشت', visit_id: 'شناسه بازدید',
    statusDescription: 'شرح وضعیت', nextStatus: 'وضعیت بعدی', visitStatus: 'وضعیت بازدید', archive: 'بایگانی',
}
const handled = new Set(['id', 'file_name', 'status', 'priority', 'full_name', 'phone_number', 'expert_name', 'date', 'description', 'result', 'statusDescription', 'notes', 'call_result', 'created_at', 'updated_at', 'attachment_url', 'attachment', 'image', 'metadata'])
const valueText = (value: unknown): string => {
    if (value === null || value === undefined || value === '') return '—'
    if (typeof value === 'boolean') return value ? 'بله' : 'خیر'
    if (typeof value === 'number') return value.toLocaleString('fa-IR')
    if (Array.isArray(value)) return value.length ? value.map(valueText).join('، ') : '—'
    if (typeof value === 'object') return Object.entries(value).map(([key, entry]) => (extraLabels[key] || key) + ': ' + valueText(entry)).join(' · ')
    return String(value)
}

type Props = {row: ActivityRow | null; onClose: () => void; onEdit?: (row: ActivityRow) => void; onStatus?: (row: ActivityRow) => void; onVisit?: (row: ActivityRow) => void}
export function FollowUpDetails({row, onClose, onEdit, onStatus, onVisit}: Props) {
    const theme = useTheme(), mobile = useMediaQuery('(max-width: 600px)')
    const extras = row ? Object.entries(row).filter(([key, value]) => !handled.has(key) && value !== null && value !== undefined && value !== '' && (!Array.isArray(value) || value.length > 0)) : []
    const section = (title: string, icon: React.ReactNode, children: React.ReactNode) => <Paper component="section" variant="outlined" className={styles.detailPanel}><Typography component="h3" className={styles.panelHeading}>{icon}{title}</Typography>{children}</Paper>
    return <Dialog open={!!row} onClose={onClose} fullWidth maxWidth="md" fullScreen={mobile} aria-labelledby="followup-detail-title" PaperProps={{className: styles.dialog, sx: {...followupTheme(theme), borderRadius: mobile ? 0 : 4}}}>
        <DialogTitle id="followup-dialog-heading" component="div" className={styles.dialogHeading}><div><Typography component="h2" id="followup-detail-title" fontSize={18} fontWeight={800}>جزئیات پیگیری</Typography>{row && <Typography fontSize={11} color="text.secondary">پروندهٔ پیگیری {row.id.toLocaleString('fa-IR')}</Typography>}</div><IconButton aria-label="بستن جزئیات پیگیری" onClick={onClose}><CloseRounded style={{color:theme.palette.text.secondary}}/></IconButton></DialogTitle>
        <DialogContent dividers className={styles.detailContent}>{row && <>
            <section className={styles.summary}><Box className={styles.summaryIcon}><ApartmentRounded/></Box><div className={styles.summaryCopy}><Typography component="h3" fontSize={{xs: 17, sm: 21}} fontWeight={800}>{row.file_name}</Typography><div className={styles.summaryBadges}><FollowUpStatus status={row.status}/><FollowUpPriority priority={row.priority}/></div></div></section>
            <div className={styles.detailGrid}>
                <div className={styles.mainColumn}>
                    {section('شرح پیگیری', <DescriptionOutlined/>, <Typography className={styles.longText}>{row.description || 'توضیحی برای این پیگیری ثبت نشده است.'}</Typography>)}
                    {section('نتیجه و روند پیگیری', <CheckCircleOutlineRounded/>, <Stack gap={2}>{[['result', 'نتیجه تماس'], ['call_result', 'نتیجه ثبت‌شده'], ['statusDescription', 'شرح وضعیت'], ['notes', 'یادداشت']].filter(([key]) => row[key] !== undefined && row[key] !== null && row[key] !== '').map(([key, label]) => <div key={key}><Typography fontSize={11} color="text.secondary" sx={{mb: .75}}>{label}</Typography><Typography className={styles.longText}>{valueText(row[key])}</Typography></div>)}{![row.result, row.call_result, row.statusDescription, row.notes].some(Boolean) && <Typography className={styles.emptyText}>هنوز نتیجه یا یادداشتی ثبت نشده است.</Typography>}</Stack>)}
                    {section('پیوست پیگیری', <AttachFileRounded/>, row.attachment_url ? <div className={styles.attachment}><div><Typography fontSize={13} fontWeight={700}>فایل پیوست پرونده</Typography><Typography fontSize={11} color="text.secondary">دریافت از فضای خصوصی پیگیری</Typography></div><Button variant="outlined" component="a" href={`${PANEL_URL}/workflows/activities/${row.id}/attachment/`} target="_blank" rel="noopener noreferrer">دریافت پیوست</Button></div> : <Typography className={styles.emptyText}>پیوستی برای این پیگیری ثبت نشده است.</Typography>)}
                </div>
                <aside className={styles.sideColumn}>
                    {section('مشتری و تماس', <PersonOutlineRounded/>, <><div className={styles.person}><Avatar sx={{bgcolor: 'action.selected', color: 'primary.main'}}>{row.full_name?.[0] || 'م'}</Avatar><div><Typography fontSize={14} fontWeight={800}>{row.full_name || 'نام مشتری ثبت نشده'}</Typography>{row.phone_number && <Typography fontSize={12} color="text.secondary"><bdi>{row.phone_number}</bdi></Typography>}</div></div>{row.phone_number ? <Button fullWidth variant="outlined" startIcon={<PhoneOutlined/>} component="a" href={'tel:' + row.phone_number} sx={{mt: 2}}>تماس با مشتری</Button> : <Typography className={styles.emptyText}>شماره تماسی ثبت نشده است.</Typography>}</>)}
                    {section('زمان و مسئول پیگیری', <CalendarMonthRounded/>, <dl className={styles.facts}><div><dt>زمان پیگیری</dt><dd>{estateDate(row.date, true)}</dd></div><div><dt>کارشناس مسئول</dt><dd>{row.expert_name || 'تعیین نشده'}</dd></div></dl>)}
                    {!!row.property_id && section('ملک مرتبط', <ApartmentRounded/>, <Stack gap={1}><Button variant="outlined" component={Link} to={`/files?demo=0&detail=${row.property_id}`}>مشاهده ملک مرتبط</Button>{onVisit && <Button onClick={() => {onClose(); onVisit(row)}}>رزرو بازدید</Button>}</Stack>)}
                </aside>
            </div>
            <Accordion variant="outlined" disableGutters elevation={0} className={styles.recordAccordion}><AccordionSummary expandIcon={<ExpandMoreRounded/>}><Typography fontSize={13} fontWeight={700}>اطلاعات ثبت و موارد تکمیلی</Typography></AccordionSummary><AccordionDetails><dl className={styles.recordFacts}><div><dt>کد پیگیری</dt><dd>{row.id.toLocaleString('fa-IR')}</dd></div><div><dt>تاریخ ثبت</dt><dd>{estateDate(row.created_at, true)}</dd></div><div><dt>آخرین ویرایش</dt><dd>{estateDate(row.updated_at, true)}</dd></div>{extras.map(([key, value]) => <div key={key}><dt>{extraLabels[key] || key}</dt><dd>{['due_at', 'contract_datetime'].includes(key) ? estateDate(String(value), true) : valueText(value)}</dd></div>)}</dl></AccordionDetails></Accordion>
        </>}</DialogContent>
        <DialogActions disableSpacing className={styles.detailActions}><Button onClick={onClose}>بستن</Button><div className={styles.primaryActions}>{row && onEdit && <Button variant="outlined" onClick={() => {onClose(); onEdit(row)}}>ویرایش پیگیری</Button>}{row && onStatus && <Button variant="contained" onClick={() => {onClose(); onStatus(row)}}>ثبت نتیجه</Button>}</div></DialogActions>
    </Dialog>
}
