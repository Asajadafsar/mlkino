import {useEffect, useRef, useState, type CSSProperties, type FormEvent} from 'react'
import {Link} from 'react-router-dom'
import {Alert, Box, Button, Chip, FormControlLabel, IconButton, MenuItem, Paper, Radio, RadioGroup, Skeleton, Stack, Switch, TextField, Tooltip, Typography, useTheme} from '@mui/material'
import {AltRouteOutlined, ArrowBackRounded, ArrowDownwardRounded, ArrowUpwardRounded, BusinessOutlined, CheckRounded, LocationOnOutlined, NotificationsNoneRounded, RefreshRounded, ScheduleRounded, SettingsOutlined} from '@mui/icons-material'
import api from '../../Core/Request'
import {PageHero} from '../../Components/Workspace/PageHero'
import {persianNumber, unpack, workflowError} from './workflowClient'
import styles from './referralWorkspace.module.css'

type Routing = {
    enabled: boolean; mode: 'round_robin' | 'market'; response_minutes: number; max_attempts: number
    geographic_priority: string[]; expert_order: number[]; notifications: boolean
    market_office_id: number | null; request_preferred_office_id: number | null
    office_options: {id: number; name: string}[]
}
type Draft = Omit<Routing, 'response_minutes' | 'max_attempts'> & {response_minutes: string | number; max_attempts: string | number}
const endpoint = 'workflows/settings/'
const names: Record<string, string> = {neighborhood: 'محله', district: 'منطقه', city: 'شهر', province: 'استان', other: 'سایر کارشناسان واجد شرایط'}
const payload = (value: Draft) => ({enabled: value.enabled, mode: value.mode, response_minutes: Number(value.response_minutes), max_attempts: Number(value.max_attempts), geographic_priority: value.geographic_priority, expert_order: value.expert_order, notifications: value.notifications, market_office_id: value.market_office_id, request_preferred_office_id: value.request_preferred_office_id})
const inRange = (value: string | number, maximum: number) => value !== '' && Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= maximum

export function RoutingSettings() {
    const theme = useTheme()
    const [value, setValue] = useState<Draft>(), [saved, setSaved] = useState<Routing>()
    const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [attempt, setAttempt] = useState(0)
    const [error, setError] = useState(''), [notice, setNotice] = useState(''), pending = useRef(false)
    const colors = {'--ref-primary': theme.palette.primary.main, '--ref-surface': theme.palette.background.paper, '--ref-background': theme.palette.background.default, '--ref-text': theme.palette.text.primary, '--ref-muted': theme.palette.text.secondary, '--ref-line': theme.palette.divider} as CSSProperties
    useEffect(() => {
        const controller = new AbortController()
        setLoading(true); setError('')
        api.get(endpoint, {signal: controller.signal}).then(response => {
            if (!controller.signal.aborted) {const data = unpack<Routing>(response); setValue(data); setSaved(data)}
        }).catch(reason => {if (!controller.signal.aborted) setError(workflowError(reason))})
            .finally(() => {if (!controller.signal.aborted) setLoading(false)})
        return () => controller.abort()
    }, [attempt])
    const update = (patch: Partial<Draft>) => {setNotice(''); setValue(old => old && ({...old, ...patch}))}
    const dirty = Boolean(value && saved && JSON.stringify(payload(value)) !== JSON.stringify(payload(saved)))
    const timeInvalid = Boolean(value && !inRange(value.response_minutes, 1440))
    const attemptsInvalid = Boolean(value && !inRange(value.max_attempts, 1000))
    const officeMissing = Boolean(value?.enabled && value.mode === 'market' && !value.market_office_id)
    const prioritiesInvalid = Boolean(value && (value.geographic_priority.length !== 5 || new Set(value.geographic_priority).size !== 5 || value.geographic_priority.some(key => !names[key])))
    const invalid = timeInvalid || attemptsInvalid || officeMissing || prioritiesInvalid
    const shift = (index: number, delta: number) => {
        if (!value || index + delta < 0 || index + delta >= value.geographic_priority.length) return
        const priority = [...value.geographic_priority]
        ;[priority[index], priority[index + delta]] = [priority[index + delta], priority[index]]
        update({geographic_priority: priority})
    }
    const save = async (event: FormEvent) => {
        event.preventDefault()
        if (!value || pending.current || !dirty || invalid) return
        pending.current = true; setBusy(true); setError(''); setNotice('')
        try {
            const result = unpack<Routing>(await api.put(endpoint, payload(value)))
            setValue(result); setSaved(result); setNotice('تنظیمات سیستم ارجاع ذخیره شد.')
        } catch (reason) {setError(workflowError(reason))}
        finally {pending.current = false; setBusy(false)}
    }
    const officeName = value?.office_options.find(office => office.id === value.market_office_id)?.name || 'انتخاب نشده'
    return <Box className={styles.workspace} style={colors} dir="rtl">
        <PageHero title="تنظیمات سیستم ارجاع" description="مسیر رسیدگی به پرونده‌ها، مسئول مقصد و مهلت پاسخ کارشناسان را متناسب با شیوهٔ کار دفتر تنظیم کنید." illustration="/assets/estate-hero-v1.webp" action={<Button component={Link} to="/assignments" variant="outlined" startIcon={<ArrowBackRounded/>}>کارتابل ارجاع‌ها</Button>}/>
        {error && <Alert severity="error" action={!value && <Button onClick={() => setAttempt(old => old + 1)}>تلاش مجدد</Button>}>{error}</Alert>}
        {notice && <Alert severity="success">{notice}</Alert>}
        {loading ? <Stack gap={2} role="status" aria-label="دریافت تنظیمات سیستم ارجاع"><Skeleton variant="rounded" height={160}/><Skeleton variant="rounded" height={290}/></Stack> : value && <Box component="form" onSubmit={save} className={styles.settingsLayout}>
            <div className={styles.settingsMain}>
                <Paper variant="outlined" className={styles.settingsSection}><div className={styles.sectionHeading}><span><SettingsOutlined/></span><div><Typography component="h2" fontSize={16} fontWeight={800}>وضعیت و روش توزیع</Typography><p>پرونده‌های جدید از کدام مسیر به مسئول رسیدگی برسند؟</p></div></div>
                    <Stack direction="row" justifyContent="space-between" alignItems="center" gap={2} flexWrap="wrap" mb={2}><FormControlLabel control={<Switch checked={value.enabled} onChange={event => update({enabled: event.target.checked})} disabled={busy}/>} label="ارجاع خودکار فعال باشد"/><Chip size="small" color={value.enabled ? 'success' : 'default'} variant="outlined" label={value.enabled ? 'فعال' : 'غیرفعال'}/></Stack>
                    <RadioGroup aria-label="روش توزیع پرونده‌ها" value={value.mode} onChange={event => update({mode: event.target.value as Routing['mode']})} className={styles.modeGrid}>
                        {([['round_robin', 'توزیع مرحله‌ای', 'ابتدا کارشناسان واجد شرایط؛ پس از رد یا پایان مهلت، نوبت بعدی.'], ['market', 'ارسال مستقیم به بازار', 'پرونده مستقیماً در اختیار دفتر بازار املاک ملکینو قرار می‌گیرد.']] as const).map(([mode, title, description]) => <label key={mode} className={styles.mode} data-selected={value.mode === mode}><Radio value={mode} disabled={busy} inputProps={{'aria-label': title}}/><div><strong>{title}</strong><p>{description}</p></div></label>)}
                    </RadioGroup>
                </Paper>
                <Paper variant="outlined" className={styles.settingsSection}><div className={styles.sectionHeading}><span><BusinessOutlined/></span><div><Typography component="h2" fontSize={16} fontWeight={800}>مقصد پرونده‌ها</Typography><p>دفتر مقصد را از فهرست دفاتر فعال انتخاب کنید.</p></div></div><Stack gap={2.5}>
                    <TextField select label="دفتر بازار املاک ملکینو" value={value.market_office_id ?? ''} disabled={busy} error={officeMissing} helperText={officeMissing ? 'برای ارسال مستقیم، دفتر مقصد را انتخاب کنید.' : 'مقصد نهایی پس از پایان مسیر توزیع یا در حالت ارسال مستقیم.'} onChange={event => update({market_office_id: event.target.value ? Number(event.target.value) : null})}><MenuItem value="">انتخاب دفتر</MenuItem>{value.office_options.map(office => <MenuItem key={office.id} value={office.id}>{office.name}</MenuItem>)}</TextField>
                    {value.mode === 'round_robin' && <TextField select label="دفتر اولویت‌دار برای نوبت اول" value={value.request_preferred_office_id ?? ''} disabled={busy} helperText="اگر انتخاب نشود، توزیع از کارشناسان محدودهٔ پرونده شروع می‌شود." onChange={event => update({request_preferred_office_id: event.target.value ? Number(event.target.value) : null})}><MenuItem value="">شروع از محدودهٔ پرونده</MenuItem>{value.office_options.map(office => <MenuItem key={office.id} value={office.id}>{office.name}</MenuItem>)}</TextField>}
                    {!value.office_options.length && <Alert severity="info" action={<Button component={Link} to="/users/agencies/create">ثبت دفتر</Button>}>دفتر فعال و قابل انتخابی دریافت نشد.</Alert>}
                </Stack></Paper>
                <Paper variant="outlined" className={styles.settingsSection}><div className={styles.sectionHeading}><span><ScheduleRounded/></span><div><Typography component="h2" fontSize={16} fontWeight={800}>مهلت و اولویت رسیدگی</Typography><p>مهلت پاسخ و ترتیب جستجوی کارشناس در توزیع مرحله‌ای.</p></div></div>
                    <div className={styles.settingsFields}><TextField type="number" label="مهلت پاسخ هر کارشناس (دقیقه)" value={value.response_minutes} disabled={busy} error={timeInvalid} helperText="عدد صحیح بین ۱ تا ۱۴۴۰ دقیقه" inputProps={{min: 1, max: 1440, step: 1}} onChange={event => update({response_minutes: event.target.value})}/><TextField type="number" label="حداکثر نوبت سایر ارجاع‌ها" value={value.max_attempts} disabled={busy} error={attemptsInvalid} helperText="عدد صحیح بین ۱ تا ۱۰۰۰ نوبت" inputProps={{min: 1, max: 1000, step: 1}} onChange={event => update({max_attempts: event.target.value})}/></div>
                    <Typography component="h3" fontSize={13} fontWeight={800} mt={3} mb={1.5}><LocationOnOutlined sx={{verticalAlign: 'middle', fontSize: 18, ml: .5}}/>ترتیب اولویت جغرافیایی</Typography>
                    {prioritiesInvalid && <Alert severity="error" sx={{mb: 2}}>ترتیب دریافتی معتبر نیست؛ تنظیمات را دوباره دریافت کنید.</Alert>}
                    <ol className={styles.priorityList}>{value.geographic_priority.map((key, index) => <li key={key}><span className={styles.rank}>{persianNumber(index + 1)}</span><strong>{names[key] || key}</strong><div className={styles.priorityActions}><IconButton size="small" aria-label={'افزایش اولویت ' + names[key]} disabled={busy || index === 0} onClick={() => shift(index, -1)}><ArrowUpwardRounded fontSize="small"/></IconButton><IconButton size="small" aria-label={'کاهش اولویت ' + names[key]} disabled={busy || index === value.geographic_priority.length - 1} onClick={() => shift(index, 1)}><ArrowDownwardRounded fontSize="small"/></IconButton></div></li>)}</ol>
                </Paper>
                <Paper variant="outlined" className={styles.settingsSection}><div className={styles.sectionHeading}><span><NotificationsNoneRounded/></span><div><Typography component="h2" fontSize={16} fontWeight={800}>اطلاع‌رسانی</Typography><p>دریافت‌کننده از ارجاع جدید مطلع شود.</p></div></div><FormControlLabel control={<Switch checked={value.notifications} disabled={busy} onChange={event => update({notifications: event.target.checked})}/>} label="ارسال اعلان ارجاع به دریافت‌کننده"/>
                    <div className={styles.saveBar}><Typography color="text.secondary" fontSize={12}>{dirty ? 'تغییرات هنوز ذخیره نشده‌اند.' : 'تنظیمات با نسخهٔ ذخیره‌شده هماهنگ است.'}</Typography><div><Button disabled={!dirty || busy} onClick={() => {setValue(saved); setError(''); setNotice('')}}>لغو تغییرات</Button><Button type="submit" variant="contained" disableElevation startIcon={<CheckRounded/>} disabled={busy || !dirty || invalid}>{busy ? 'در حال ذخیره…' : 'ذخیره تنظیمات'}</Button></div></div>
                </Paper>
            </div>
            <aside className={styles.settingsAside}><Paper variant="outlined" className={styles.settingsSection}><Typography component="h2" fontSize={15} fontWeight={800}><AltRouteOutlined sx={{verticalAlign: 'middle', ml: 1}}/>خلاصه مسیر ارجاع</Typography><dl><div><dt>ارجاع خودکار</dt><dd>{value.enabled ? 'فعال' : 'غیرفعال'}</dd></div><div><dt>روش توزیع</dt><dd>{value.mode === 'market' ? 'ارسال مستقیم' : 'مرحله‌ای'}</dd></div><div><dt>دفتر بازار</dt><dd>{officeName}</dd></div>{value.mode === 'round_robin' && <><div><dt>مهلت هر نوبت</dt><dd>{persianNumber(value.response_minutes)} دقیقه</dd></div><div><dt>اولویت نخست</dt><dd>{names[value.geographic_priority[0]] || 'نامشخص'}</dd></div></>}<div><dt>اعلان</dt><dd>{value.notifications ? 'فعال' : 'غیرفعال'}</dd></div></dl></Paper>
                <Alert severity="info">در توزیع مرحله‌ای، پس از پایان مهلت یا رد پرونده، نوبت به کارشناس بعدی می‌رسد. مهلت جدید هنگام ثبت نوبت محاسبه می‌شود.</Alert>
                <Tooltip title={dirty ? 'ابتدا تغییرات را ذخیره یا لغو کنید.' : 'دریافت تنظیمات ذخیره‌شده'}><span><Button fullWidth startIcon={<RefreshRounded/>} disabled={loading || busy || dirty} onClick={() => setAttempt(old => old + 1)}>بازخوانی تنظیمات</Button></span></Tooltip>
            </aside>
        </Box>}
    </Box>
}
