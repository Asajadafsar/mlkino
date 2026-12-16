import {PanelPagination as Pagination} from '../../Components/Pagination/PanelPagination'
import {useEffect, useState} from 'react'
import {Link, Navigate, useNavigate, useParams, useSearchParams} from 'react-router-dom'
import {Alert, Avatar, Box, Button, ButtonBase, Chip, Dialog, DialogContent, DialogTitle, IconButton, Paper, Skeleton, Stack, Tab, Tabs, TextField, Typography, useMediaQuery, useTheme} from '@mui/material'
import PeopleOutlineRounded from '@mui/icons-material/PeopleOutlineRounded'
import HomeWorkOutlined from '@mui/icons-material/HomeWorkOutlined'
import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded'
import CloseRounded from '@mui/icons-material/CloseRounded'
import PhoneOutlined from '@mui/icons-material/PhoneOutlined'
import PlaceOutlined from '@mui/icons-material/PlaceOutlined'
import RefreshRounded from '@mui/icons-material/RefreshRounded'
import DescriptionOutlined from '@mui/icons-material/DescriptionOutlined'
import AssignmentOutlined from '@mui/icons-material/AssignmentOutlined'
import api from '../../Core/Request'
import {usePanelSettings} from '../../Core/PanelSettingsContext'
import {FilterPanel} from '../../Components/Filter/FilterPanel'
import {EstateHero} from '../../Components/Estate/EstateWorkspace'
import FileCard, {FileHandlers} from '../Files/FileCard'
import {FileRecord, fileTitle} from '../Files/filePresentation'
import {label, persianNumber, unpack, workflowError} from '../Workflows/workflowClient'
import styles from './contactsWorkspace.module.css'

type Group = 'owners' | 'customers'
type Contact = {id: number; name: string; phone: string; phone2?: string; national_code?: string; roles: string[]; city?: string; province?: string; job?: string; notes?: string; property_count: number; file_count: number; request_count: number; contract_count: number}
type Contract = {id: number; status: string; contract_type: string; date: string}
type Related = {property: FileRecord & {kind: 'file' | 'request'}; roles: string[]; direct: boolean; contracts: Contract[]}
type Page<T> = {results: T[]; total_results: number; page_size: number}
type ContactPage = Page<Contact> & {group_counts: Record<Group, number>}
type PropertyPage = Page<Related> & {contact: Contact}
const groups = {owners: {title: 'صاحبان ملک', description: 'مالکین و موجران'}, customers: {title: 'متقاضیان ملک', description: 'خریداران و مستأجران'}}

export function LegacyContactRoute({group = 'owners'}: {group?: Group}) {
    const {id} = useParams()
    return <Navigate replace to={`/crm/${group}${id ? '?contact=' + encodeURIComponent(id) : ''}`}/>
}

function ContactProperties({id, onClose}: {id: number; onClose: () => void}) {
    const navigate = useNavigate(), theme = useTheme(), mobile = useMediaQuery(theme.breakpoints.down('sm'))
    const [page, setPage] = useState(1), [data, setData] = useState<PropertyPage>(), [busy, setBusy] = useState(true)
    const [error, setError] = useState(''), [attempt, setAttempt] = useState(0)
    useEffect(() => {
        let active = true
        const controller = new AbortController()
        setBusy(true); setError(''); setData(undefined)
        api.get(`workflows/contacts/${id}/properties/`, {params: {page, page_size: 12}, signal: controller.signal})
            .then(response => {if (active) setData(unpack<PropertyPage>(response))})
            .catch(reason => {if (active) setError(workflowError(reason))})
            .finally(() => {if (active) setBusy(false)})
        return () => {active = false; controller.abort()}
    }, [id, page, attempt])
    const handlers: FileHandlers = {
        canManage: false, onView: file => navigate(`/files?demo=0&detail=${file.id}`), onEdit: () => {}, onArchive: () => {}, onError: setError,
        onShare: async files => {try {await navigator.clipboard.writeText(files.map(file => new URL(`/files?demo=0&detail=${file.id}`, window.location.origin).href).join('\n'))} catch {setError('کپی پیوند انجام نشد؛ دوباره تلاش کنید.')}},
    }
    return <Dialog open onClose={onClose} fullWidth maxWidth="lg" fullScreen={mobile} aria-labelledby="contact-properties-title" PaperProps={{sx: {borderRadius: {xs: 0, sm: 4}}}}>
        <DialogTitle component="div" sx={{borderBottom: '1px solid', borderColor: 'divider', pr: 7}}>
            <Typography id="contact-properties-title" component="h2" fontSize={20} fontWeight={900}>{data?.contact.name || 'ملک‌های مرتبط'}</Typography>
            <Typography variant="body2" color="text.secondary">فایل‌ها، درخواست‌ها و قراردادهای مرتبط با این شخص</Typography>
            <IconButton aria-label="بستن ملک‌های مرتبط" onClick={onClose} sx={{position: 'absolute', right: 12, top: 14}}><CloseRounded/></IconButton>
        </DialogTitle>
        <DialogContent sx={{p: {xs: 2, sm: 3}}}>
            {error && <Alert severity="error" sx={{mt: 2}} action={<Button onClick={() => setAttempt(value => value + 1)}>تلاش مجدد</Button>}>{error}</Alert>}
            {busy ? <Stack gap={2} sx={{pt: 3}} aria-label="دریافت ملک‌های مرتبط"><Skeleton height={80}/><Skeleton variant="rounded" height={280}/></Stack> : data && <>
                <Paper variant="outlined" sx={{p: 2, my: 2.5, borderRadius: 3}}>
                    <Stack direction="row" flexWrap="wrap" gap={1.5} alignItems="center">
                        <Avatar sx={{bgcolor: 'action.hover', color: 'primary.main'}}>{data.contact.name[0]}</Avatar>
                        <Stack gap={.5} flex={1} minWidth={150}><Typography fontWeight={800}>{data.contact.name}</Typography><Typography component="a" href={`tel:${data.contact.phone}`} dir="ltr" sx={{alignSelf: 'flex-start', color: 'primary.main', textDecoration: 'none'}}>{data.contact.phone}</Typography></Stack>
                        {data.contact.roles.map(role => <Chip key={role} size="small" label={label(role)} variant="outlined"/>)}
                    </Stack>
                    <Stack direction="row" flexWrap="wrap" gap={2} sx={{mt: 2}} color="text.secondary">
                        <Typography variant="body2">{persianNumber(data.total_results)} پروندهٔ مرتبط</Typography>
                        <Typography variant="body2">{persianNumber(data.contact.contract_count)} قرارداد ثبت‌شده</Typography>
                        {data.contact.city && <Typography variant="body2">{[data.contact.province, data.contact.city].filter(Boolean).join('، ')}</Typography>}
                        {data.contact.phone2 && <Typography component="a" href={`tel:${data.contact.phone2}`} variant="body2">تلفن دوم: {data.contact.phone2}</Typography>}
                        {data.contact.national_code && <Typography variant="body2">کد ملی: {data.contact.national_code}</Typography>}
                        {data.contact.job && <Typography variant="body2">شغل: {data.contact.job}</Typography>}
                    </Stack>
                    {data.contact.notes && <Typography variant="body2" sx={{mt: 1.5, whiteSpace: 'pre-wrap'}}>{data.contact.notes}</Typography>}
                </Paper>
                {!data.results.length ? <EmptyState title="ملک مرتبطی برای نمایش وجود ندارد" description="فقط فایل‌ها، درخواست‌ها و قراردادهای ثبت‌شده در محدودهٔ دسترسی شما نمایش داده می‌شوند."/> : <div className={styles.properties}>
                    {data.results.map(item => <section key={item.property.id} className={styles.property} aria-label={`پرونده ${fileTitle(item.property)}`}>
                        <Stack direction="row" gap={.75} flexWrap="wrap" sx={{mb: 1.25}}>
                            <Chip size="small" color="primary" variant="outlined" label={item.property.kind === 'request' ? 'درخواست مشتری' : item.direct ? 'فایل مرتبط' : 'ملک قرارداد'}/>
                            {item.roles.map(role => <Chip size="small" key={role} label={label(role)}/>)}
                        </Stack>
                        {item.property.kind === 'file' ? <FileCard file={item.property} handlers={handlers}/> : <Paper variant="outlined" sx={{p: 3, borderRadius: 3, flex: 1}}>
                            <HomeWorkOutlined color="primary" sx={{fontSize: 36}}/><Typography component="h3" fontWeight={800} sx={{my: 1.5}}>{fileTitle(item.property)}</Typography>
                            <Typography color="text.secondary">{item.property.city || 'شهر ثبت نشده'} · {item.property.contractType || 'نوع معامله ثبت نشده'}</Typography>
                            <Button component={Link} to={`/requests/${item.property.id}`} sx={{mt: 2}}>مشاهدهٔ درخواست</Button>
                        </Paper>}
                        {!!item.contracts.length && <Stack gap={1} sx={{mt: 1.5}}>
                            {item.contracts.map(contract => <Paper key={contract.id} variant="outlined" sx={{p: 1.5, borderRadius: 2.5}}>
                                <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
                                    <Button component={Link} to={`/contracts/${contract.id}`} size="small">قرارداد {persianNumber(contract.id)}{contract.contract_type ? ` · ${contract.contract_type}` : ''}</Button>
                                    <Chip size="small" variant="outlined" label={contract.status || 'وضعیت ثبت نشده'} color={contract.status === 'نهایی' ? 'success' : 'default'}/>
                                </Stack>
                            </Paper>)}
                        </Stack>}
                    </section>)}
                </div>}
                {data.total_results > data.page_size && <Pagination total={data.total_results} pageSize={data.page_size} sx={{mt: 3}} page={page} count={Math.ceil(data.total_results / data.page_size)} onChange={(_, value) => setPage(value)}/>}
            </>}
        </DialogContent>
    </Dialog>
}

function EmptyState({title, description}: {title: string; description: string}) {
    return <Stack alignItems="center" textAlign="center" spacing={1.5} sx={{p: {xs: 3, sm: 6}}}>
        <Avatar sx={{width: 64, height: 64, bgcolor: 'action.hover', color: 'primary.main'}}><PeopleOutlineRounded fontSize="large"/></Avatar>
        <Typography component="h2" fontSize={18} fontWeight={800}>{title}</Typography>
        <Typography color="text.secondary" sx={{maxWidth: 430, lineHeight: 2}}>{description}</Typography>
    </Stack>
}

export default function ContactsWorkspace() {
    const {group: pathGroup} = useParams(), navigate = useNavigate(), [params, setParams] = useSearchParams()
    const theme = useTheme()
    const {settings} = usePanelSettings()
    const group: Group = pathGroup === 'customers' ? 'customers' : 'owners'
    const contactId = Number(params.get('contact')) || null
    const [search, setSearch] = useState(''), [query, setQuery] = useState(''), [page, setPage] = useState(1)
    const [data, setData] = useState<ContactPage>(), [busy, setBusy] = useState(true), [error, setError] = useState(''), [attempt, setAttempt] = useState(0)
    useEffect(() => {const timer = setTimeout(() => {setQuery(search.trim()); setPage(1)}, 300); return () => clearTimeout(timer)}, [search])
    useEffect(() => {
        let active = true
        const controller = new AbortController()
        setBusy(true); setError(''); setData(undefined)
        api.get('workflows/contacts/', {params: {group, search: query || undefined, page}, signal: controller.signal})
            .then(response => {if (active) setData(unpack<ContactPage>(response))})
            .catch(reason => {if (active) setError(workflowError(reason))})
            .finally(() => {if (active) setBusy(false)})
        return () => {active = false; controller.abort()}
    }, [group, query, page, attempt])
    const closeContact = () => {const next = new URLSearchParams(params); next.delete('contact'); setParams(next)}
    const cardStyle = {
        '--contact-accent': group === 'owners' ? theme.palette.primary.main : theme.palette.secondary.main,
        '--contact-on-accent': group === 'owners' ? theme.palette.primary.contrastText : theme.palette.secondary.contrastText,
        '--contact-surface': theme.palette.background.paper,
        '--contact-background': theme.palette.background.default,
        '--contact-text': theme.palette.text.primary,
        '--contact-muted': theme.palette.text.secondary,
        '--contact-divider': theme.palette.divider,
    } as React.CSSProperties
    return <Box dir="rtl" className={styles.workspace}>
        <EstateHero title="اشخاص و ملک‌های مرتبط" description="صاحبان ملک و متقاضیان را در یک صفحه ببینید و پرونده‌های هر شخص را دنبال کنید." icon={<PeopleOutlineRounded/>}/>
        <Paper variant="outlined" sx={{borderRadius: 4, overflow: 'hidden'}}>
            <Tabs value={group} onChange={(_, value: Group) => {setPage(1); navigate(`/crm/${value}`)}} variant="fullWidth" aria-label="گروه مخاطبین" sx={{borderBottom: '1px solid', borderColor: 'divider'}}>
                {(['owners', 'customers'] as Group[]).map(key => <Tab key={key} value={key} disabled={settings.features[key] === false} label={<Stack alignItems="center" gap={.5}><Typography component="span" fontWeight={800}>{groups[key].title}{data ? ` (${persianNumber(data.group_counts[key])})` : ''}</Typography><Typography component="span" fontSize={11} color="text.secondary">{groups[key].description}</Typography></Stack>}/>)}
            </Tabs>
            <Box sx={{p: {xs: 1.5, sm: 3}}}>
                <FilterPanel actions={<Button startIcon={<RefreshRounded/>} disabled={busy} onClick={() => setAttempt(value => value + 1)}>بازخوانی</Button>}>
                    <TextField fullWidth label="جستجو در نام یا شماره تماس" value={search} onChange={event => setSearch(event.target.value)} inputProps={{maxLength: 200}}/>
                </FilterPanel>
                {error && <Alert severity="error" sx={{my: 2}} action={<Button onClick={() => setAttempt(value => value + 1)}>تلاش مجدد</Button>}>{error}</Alert>}
                {busy ? <div className={styles.cards} aria-label="دریافت مخاطبین">{[1, 2, 3, 4].map(key => <Skeleton key={key} variant="rounded" height={350}/>)}</div> : data && <>
                    <Typography color="text.secondary" fontSize={13} sx={{my: 2}}>{persianNumber(data.total_results)} شخص · {groups[group].description}</Typography>
                    {!data.results.length ? <EmptyState title={query ? 'مخاطبی پیدا نشد' : `هنوز ${groups[group].title} ثبت نشده‌اند`} description={query ? 'نام یا شماره تماس دیگری را جستجو کنید.' : 'مخاطبین با ثبت فایل، درخواست یا ارتباط قراردادی وارد این فهرست می‌شوند.'}/> : <div className={styles.cards}>
                        {data.results.map(contact => <ButtonBase key={contact.id} className={styles.card} style={cardStyle} onClick={() => {const next = new URLSearchParams(params); next.set('contact', String(contact.id)); setParams(next)}} aria-label={`ملک‌های مرتبط با ${contact.name}`}>
                            <div className={styles.cardCover}>
                                <span className={styles.coverLabel}>{group === 'owners' ? <HomeWorkOutlined/> : <PeopleOutlineRounded/>}{groups[group].title}</span>
                                <span className={styles.coverArtwork} aria-hidden="true">{group === 'owners' ? <HomeWorkOutlined/> : <PeopleOutlineRounded/>}</span>
                            </div>
                            <div className={styles.cardBody}>
                                <div className={styles.cardHeading}>
                                    <Avatar className={styles.contactAvatar}>{contact.name[0]}</Avatar>
                                    <div className={styles.identity}><Typography component="h2" fontSize={18} fontWeight={900}>{contact.name}</Typography>{contact.job && <Typography component="span" fontSize={12} color="text.secondary">{contact.job}</Typography>}</div>
                                </div>
                                <div className={styles.roles}>{contact.roles.map(role => <Chip key={role} size="small" label={label(role)}/>)}</div>
                                <div className={styles.contactInfo}>
                                    <div className={styles.phone}><span className={styles.infoIcon}><PhoneOutlined/></span><span dir="ltr">{contact.phone}</span><span className={styles.infoLabel}>شماره تماس</span></div>
                                    <div className={styles.location}><span className={styles.infoIcon}><PlaceOutlined/></span><span>{[contact.province, contact.city].filter(Boolean).join('، ') || 'موقعیت ثبت نشده'}</span></div>
                                </div>
                                <div className={styles.facts}>
                                    <span><HomeWorkOutlined/><strong>{persianNumber(contact.file_count)}</strong><small>فایل ملکی</small></span>
                                    <span><AssignmentOutlined/><strong>{persianNumber(contact.request_count)}</strong><small>درخواست</small></span>
                                    <span><DescriptionOutlined/><strong>{persianNumber(contact.contract_count)}</strong><small>قرارداد</small></span>
                                </div>
                            </div>
                            <div className={styles.cardFooter}><span><strong>مشاهدهٔ پرونده‌های مرتبط</strong><small>فایل‌ها، درخواست‌ها و قراردادها</small></span><span className={styles.viewArrow}><ArrowBackRounded fontSize="small"/></span></div>
                        </ButtonBase>)}
                    </div>}
                    {data.total_results > data.page_size && <Pagination total={data.total_results} pageSize={data.page_size} sx={{mt: 3}} page={page} count={Math.ceil(data.total_results / data.page_size)} onChange={(_, value) => setPage(value)}/>}
                </>}
            </Box>
        </Paper>
        {contactId && <ContactProperties key={contactId} id={contactId} onClose={closeContact}/>}
    </Box>
}
