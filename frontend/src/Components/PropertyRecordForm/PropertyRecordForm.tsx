import {FieldScope} from './FieldScope'
import {RecordFormScope} from './RecordFormScope'
import {usePanelSettings} from '../../Core/PanelSettingsContext'
import {resolveRecordRules} from '../../Core/RecordFormTypes'
import CustomTechnicalFields from './steps/CustomTechnicalFields'
import {useCallback, useEffect, useMemo, useRef, useState, useId, type Dispatch, type ReactNode, type SetStateAction} from 'react'
import {Alert, Box, Button, Chip, CircularProgress, LinearProgress, Stack, Step, StepButton, Stepper, Tab, Tabs, Typography, useMediaQuery, useTheme} from '@mui/material'
import {alpha, lighten} from '@mui/material/styles'
import {Link} from 'react-router-dom'
import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded'
import ArrowForwardRounded from '@mui/icons-material/ArrowForwardRounded'
import CheckRounded from '@mui/icons-material/CheckRounded'
import HomeWorkOutlined from '@mui/icons-material/HomeWorkOutlined'
import SaveOutlined from '@mui/icons-material/SaveOutlined'
import {TypeGate} from './components/TypeGate'
import {BaseStep} from './steps/BaseStep'
import {FinancialStep} from './steps/FinancialStep'
import {TechnicalStep} from './steps/TechnicalStep'
import {OwnerStep} from './steps/OwnerStep'
import {ImagesStep} from './steps/ImagesStep'
import {DescriptionStep} from './steps/DescriptionStep'
import {AdTextStep} from './steps/AdTextStep'
import {STEPS_BY_MODE, STEP_CONTENT_HEIGHT, MODE_TITLE} from './constants'
import {RecordReview} from './RecordReview'
import {recordSteps, recordErrorStep, type RecordStepId} from './recordSteps'
import {recordValidation, recordValidationStep} from './recordValidation'
import type {PropertyType, RecordMode} from './types'
import './recordWorkflow.css'

export type RecordSubmission = {
    onSubmit: () => void | Promise<void>; label: string; busy?: boolean; disabled?: boolean; error?: string;
    fieldErrors?: Record<string, string>; onDraft?: () => void | Promise<void>;
}
function StepNumber({active, completed, icon}: {active?: boolean; completed?: boolean; icon?: ReactNode}) {
    return <span className={'record-step-number'+(active?' is-active':'')+(completed?' is-visited':'')}>{completed ? <CheckRounded/> : typeof icon === 'number' ? icon.toLocaleString('fa-IR') : icon}</span>
}
export function PropertyRecordForm({property, setProperty, resource, mode = 'file', editMode = false, submission, notice, tools, title}: {
    property: PropertyType; setProperty: Dispatch<SetStateAction<PropertyType>>; resource: string; mode?: RecordMode; editMode?: boolean;
    submission?: RecordSubmission; notice?: ReactNode; tools?: ReactNode; title?: string;
}) {
    const {settings} = usePanelSettings()
    const configured = settings.recordForms?.config || {}
    const legacy = settings.technicalFields?.config || {}
    const rules = mode !== 'ad' && property ? resolveRecordRules(configured, legacy, mode, property.propertyType) : null
    const typeField = rules?.builtins.propertyType
    const contractField = rules?.builtins.contractType
    const inferredType = typeField?.hidden || typeField?.required === false ? typeField.defaultValue || 'آپارتمان' : ''
    const inferredContract = contractField?.hidden || contractField?.required === false ? contractField.defaultValue || 'فروش' : ''
    const defaultProvince = rules?.builtins.province?.hidden ? rules.builtins.province.defaultValue : undefined
    const defaultCounty = rules?.builtins.county?.hidden ? rules.builtins.county.defaultValue : undefined
    const defaultCity = rules?.builtins.city?.hidden ? rules.builtins.city.defaultValue : undefined
    useEffect(() => {
        if (!inferredType && !inferredContract && !defaultProvince && !defaultCounty && !defaultCity) return
        setProperty(value => ({
            ...value, propertyType: value.propertyType || inferredType, contractType: value.contractType || inferredContract,
            province: value.province || defaultProvince, county: value.county || defaultCounty, city: value.city || defaultCity || '',
        }))
    }, [setProperty, inferredType, inferredContract, defaultProvince, defaultCounty, defaultCity])
    const theme = useTheme()
    const wide = useMediaQuery('(min-width:1100px)')
    const [activeId, setActiveId] = useState<RecordStepId>(() => property?.contractType || inferredContract || contractField?.hidden ? 'base' : 'contract')
    const [visited, setVisited] = useState<RecordStepId[]>(() => property?.contractType || inferredContract ? ['contract', 'base'] : ['contract'])
    const [adTab, setAdTab] = useState(0), [adChoosing,setAdChoosing] = useState(false)
    const headingId = useId()
    const adContent = useRef<HTMLDivElement>(null)
    const heading = useRef<HTMLHeadingElement>(null), focusRequested = useRef(false)
    const stepFields = useRef<HTMLFieldSetElement>(null)
    const invalidField = useRef<string>()
    const [validationAttempt, setValidationAttempt] = useState(0)
    const [checkedSteps, setCheckedSteps] = useState<RecordStepId[]>([])
    const validation = mode !== 'ad' && property ? recordValidation(property, mode, rules?.builtins || {}, settings.fields)
        : {required: new Set<string>(), errors: {} as Record<string, string>}
    const fieldStep = (key: string) => recordValidationStep(key, mode === 'request' ? 'request' : 'file')
    const fieldErrors = Object.fromEntries(Object.entries(validation.errors).filter(([key]) => checkedSteps.includes(fieldStep(key))))
    const steps = useMemo(() => recordSteps(mode === 'request' ? 'request' : 'file', !!contractField?.hidden)
        .map(step => step.id === 'owner' && property?.contractType === 'رهن و اجاره' ? {...step, title:'اطلاعات موجر'} : step), [mode, contractField?.hidden, property?.contractType])
    const activeIndex = Math.max(0, steps.findIndex(step => step.id === activeId)), current = steps[activeIndex]
    const goToStep = useCallback((id: RecordStepId) => {
        focusRequested.current = true
        setVisited(previous => previous.includes(id) ? previous : [...previous, id])
        setActiveId(id)
    }, [])
    const validateBefore = (target: number) => {
        const ids = steps.slice(0, target).map(step => step.id)
        setCheckedSteps(previous => Array.from(new Set([...previous, ...ids])))
        const invalidStep = ids.find(id => Object.keys(validation.errors).some(key => fieldStep(key) === id))
        const key = Object.keys(validation.errors).find(key => fieldStep(key) === invalidStep)
        if (!key) return true
        invalidField.current = key
        setValidationAttempt(value => value + 1)
        goToStep(invalidStep!)
        return false
    }
    const navigateToStep = (id: RecordStepId) => {
        const target = steps.findIndex(step => step.id === id)
        if (target > activeIndex && !validateBefore(target)) return
        goToStep(id)
    }
    useEffect(() => {
        if (!focusRequested.current) return
        focusRequested.current = false
        heading.current?.focus({preventScroll: true})
    }, [activeId])
    useEffect(() => {
        const key = invalidField.current
        if (!key || activeId !== recordValidationStep(key, mode === 'request' ? 'request' : 'file')) return
        invalidField.current = undefined
        const input = stepFields.current?.querySelector<HTMLElement>(`[data-record-field="${key}"] [role="combobox"], [data-record-field="${key}"] input:not([type="hidden"]), [data-record-field="${key}"] textarea`)
        ;(input || heading.current)?.focus({preventScroll: true})
    }, [activeId, validationAttempt, mode])
    useEffect(() => {
        const key = Object.keys(submission?.fieldErrors || {})[0]
        if (key && mode !== 'ad') goToStep(recordErrorStep(key, mode))
    }, [submission?.fieldErrors, mode, goToStep])
    if (!property) return null
    const stepProps = {property, setProperty, resource}
    const chooseContract = (value: string) => {setProperty(previous => ({...previous, contractType:value})); goToStep('base')}
    if (mode === 'ad') {
        if (adChoosing || !property.contractType) return <TypeGate value={property.contractType} title="نوع معامله دیوارکوب را انتخاب کنید" onSelect={value => {setProperty(previous=>({...previous,contractType:value}));setAdChoosing(false)}}/>
        return <Stack gap={3}><Stack direction="row" justifyContent="space-between" alignItems="center"><Typography variant="subtitle2" color="text.secondary">{MODE_TITLE.ad} · {property.contractType}</Typography><Button type="button" size="small" onClick={()=>{setAdChoosing(true);setAdTab(0)}}>تغییر نوع</Button></Stack><Tabs variant="scrollable" scrollButtons="auto" allowScrollButtonsMobile value={adTab} sx={{minHeight:40,borderBottom:1,borderColor:'divider','& .MuiTab-root':{minHeight:40,fontWeight:600}}} onChange={(_, value) => {setAdTab(value);if(adContent.current)adContent.current.scrollTop=0}}>{STEPS_BY_MODE.ad.map(label => <Tab key={label} label={label}/>)}</Tabs>
            <Box ref={adContent} sx={{minHeight:STEP_CONTENT_HEIGHT,maxHeight:STEP_CONTENT_HEIGHT,overflowY:'auto',pr:.5,pt:1.5}}><FieldScope.Provider value="ad"><RecordFormScope.Provider value={null}>{adTab === 0 ? <><BaseStep {...stepProps} mode="ad"/><FinancialStep {...stepProps} mode="ad"/><TechnicalStep {...stepProps} mode="ad"/></> : <AdTextStep {...stepProps}/>}</RecordFormScope.Provider></FieldScope.Provider></Box>
        </Stack>
    }
    const name = mode === 'file' ? 'فایل' : 'درخواست'
    const pageTitle = title || `${editMode ? 'ویرایش' : mode === 'file' ? 'افزودن' : 'ثبت'} ${name}${editMode ? '' : ' جدید'}`
    const busy = Boolean(submission?.busy), last = activeIndex === steps.length - 1
    const quickSave = editMode && !last && Boolean(submission)
    const content = () => {
        switch (current.id) {
            case 'contract': return <TypeGate workflow request={mode === 'request'} value={property.contractType} hint={contractField?.hint}
                title={contractField?.label || (mode === 'request' ? 'نوع درخواست را انتخاب کنید' : 'نوع فایل را انتخاب کنید')} onSelect={chooseContract}/>
            case 'base': return <BaseStep {...stepProps} mode={mode} editMode={editMode}/>
            case 'financial': return <FinancialStep {...stepProps} mode={mode}/>
            case 'owner': case 'applicant': return <OwnerStep {...stepProps} mode={mode}/>
            case 'technical': return <TechnicalStep {...stepProps} mode={mode}/>
            case 'description': return <Stack gap={3}>{mode === 'file' && <section className="record-media-area"><ImagesStep {...stepProps}/></section>}<DescriptionStep {...stepProps}/></Stack>
            case 'review': return <RecordReview property={property} mode={mode} onEdit={goToStep} customFields={rules?.fields || []}/>
        }
    }
    const submit = () => {
        if (busy || !submission || submission.disabled || !validateBefore(steps.length)) return
        void submission.onSubmit()
    }
    const advance = () => {
        if (busy || (current.id === 'contract' && !property.contractType)) return
        if (!last) navigateToStep(steps[activeIndex + 1].id)
        else submit()
    }
    const style = {
        '--record-ink':theme.palette.text.primary, '--record-muted':theme.palette.text.secondary,
        '--record-paper':theme.palette.background.paper, '--record-line':theme.palette.divider,
        '--record-primary':theme.palette.mode === 'dark' ? lighten(theme.palette.primary.main,.4) : theme.palette.primary.main,
        '--record-tint':alpha(theme.palette.primary.main,.08), '--record-soft':alpha(theme.palette.primary.main,.035),
        '--record-shadow':alpha(theme.palette.primary.dark,.06),
    } as React.CSSProperties
    return <Box component="form" noValidate className="record-workflow" style={style} onSubmit={event => {event.preventDefault(); advance()}} aria-label={pageTitle} aria-busy={busy}>
        <header className="record-workflow-hero"><div className="record-workflow-heading"><span className="record-workflow-symbol"><HomeWorkOutlined/></span><div><span className="record-eyebrow">{editMode ? 'به‌روزرسانی پرونده' : 'پرونده جدید'}</span><h1>{pageTitle}</h1><p>{editMode ? 'اطلاعات ثبت‌شده را در هر مرحله بررسی و اصلاح کنید.' : 'اطلاعات را مرحله‌به‌مرحله وارد کنید و پیش از ثبت، مرور کنید.'}</p></div></div>
            <div className="record-workflow-meta">{property.contractType && <Chip size="small" label={property.contractType}/>} {property.propertyType && <Chip size="small" label={property.propertyType}/>}<Button type="button" component={Link} disabled={busy} to={'/'+resource} startIcon={<ArrowForwardRounded/>}>بازگشت به فهرست</Button></div>
        </header>
        {notice}
        {tools && <fieldset disabled={busy} className="record-workflow-tools">{tools}</fieldset>}
        <div className="record-workflow-layout"><aside className="record-workflow-rail">
            <div className="record-progress-heading"><span>مراحل {editMode ? 'ویرایش' : 'ثبت'} {name}</span><strong>{(activeIndex+1).toLocaleString('fa-IR')}<small> / {steps.length.toLocaleString('fa-IR')}</small></strong></div>
            <LinearProgress variant="determinate" value={(activeIndex+1)/steps.length*100} aria-label="پیشرفت مراحل"/>
            <Stepper nonLinear activeStep={activeIndex} orientation={wide?'vertical':'horizontal'} aria-label={'مراحل '+name}>
                {steps.map((step, index) => <Step key={step.id} completed={visited.includes(step.id) && index !== activeIndex}>
                    <StepButton type="button" disabled={busy} onClick={() => navigateToStep(step.id)} aria-label={`مرحله ${index+1}: ${step.title}`} aria-current={index===activeIndex?'step':undefined}
                        icon={<StepNumber active={index===activeIndex} completed={visited.includes(step.id)&&index!==activeIndex} icon={index+1}/>} optional={wide?<small>{visited.includes(step.id)&&index!==activeIndex?'مرور شد':step.hint}</small>:undefined}>{step.title}</StepButton>
                </Step>)}
            </Stepper>
            <p className="record-workflow-rail-note">جابه‌جایی بین مراحل، اطلاعات واردشده را پاک نمی‌کند. {editMode ? 'با دکمهٔ ذخیره تغییرات، از هر مرحله ویرایش را ذخیره کنید.' : 'ثبت نهایی در مرحله آخر انجام می‌شود.'}</p>
        </aside>
        <section className="record-workflow-main" aria-labelledby={headingId}><header className="record-current-step"><div><span className="record-eyebrow">مرحله {(activeIndex+1).toLocaleString('fa-IR')} از {steps.length.toLocaleString('fa-IR')}</span><h2 id={headingId} ref={heading} tabIndex={-1}>{current.title}</h2><p>{current.hint}</p></div>{current.id!=='contract'&&!contractField?.hidden&&<Button type="button" disabled={busy} onClick={() => goToStep('contract')}>تغییر نوع معامله</Button>}</header>
            {submission?.error && <Alert severity="error" className="record-submit-error"><strong>{submission.error}</strong>{Object.entries(submission.fieldErrors || {}).map(([key,message]) => <Button key={key} type="button" color="inherit" onClick={() => goToStep(recordErrorStep(key,mode))}>{message}</Button>)}</Alert>}
            {Object.keys(fieldErrors).some(key => fieldStep(key) === current.id) && <Alert severity="error">برای ادامه، فیلدهای الزامی این مرحله را تکمیل کنید.</Alert>}
            <fieldset ref={stepFields} disabled={busy} className="record-step-fields"><FieldScope.Provider value={`${mode}.${property.contractType==='رهن و اجاره'?'rent':'sale'}`}><RecordFormScope.Provider value={rules ? {kind:mode,builtins:rules.builtins,requiredFields:validation.required,errors:fieldErrors}:null}>
                {content()}
                {rules && current.section && <CustomTechnicalFields fields={rules.fields.filter(field => field.section===current.section)} {...stepProps}/>}
            </RecordFormScope.Provider></FieldScope.Provider></fieldset>
        </section></div>
        <footer className={'record-workflow-footer'+(quickSave?' record-workflow-footer-edit':'')}><div className="record-footer-back">{activeIndex>0?<Button type="button" variant="outlined" disabled={busy} startIcon={<ArrowForwardRounded/>} onClick={() => goToStep(steps[activeIndex-1].id)}>بازگشت به مرحلهٔ قبل</Button>:<Button type="button" component={Link} disabled={busy} to={'/'+resource}>انصراف</Button>}<span>{last?'اطلاعات پیش از ثبت قابل ویرایش است.':`مرحله بعد: ${steps[activeIndex+1]?.title}`}</span></div>
            <div className="record-footer-primary">{submission?.onDraft && <Button type="button" disabled={busy||!property.contractType||!property.propertyType} onClick={() => void submission.onDraft?.()}>ذخیره پیش‌نویس</Button>}
                {(!last||submission) && <Button type="submit" variant={quickSave?'outlined':'contained'} disabled={busy || (last?submission?.disabled||!property.contractType:current.id==='contract'&&!property.contractType)}
                    endIcon={busy&&!quickSave?<CircularProgress size={17} color="inherit"/>:last?<SaveOutlined/>:<ArrowBackRounded/>}>{busy&&!quickSave?'در حال ذخیره…':last?submission?.label:'مرحلهٔ بعد'}</Button>}
                {quickSave && <Button type="button" variant="contained" disabled={busy || submission?.disabled || !property.contractType} onClick={submit}
                    endIcon={busy?<CircularProgress size={17} color="inherit"/>:<SaveOutlined/>}>{busy?'در حال ذخیره…':submission?.label}</Button>}
            </div>
        </footer>
    </Box>
}
