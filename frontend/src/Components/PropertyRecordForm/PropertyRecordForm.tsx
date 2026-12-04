import {FieldScope} from './FieldScope'
import {RecordFormScope} from './RecordFormScope'
import {usePanelSettings} from '../../Core/PanelSettingsContext'
import {resolveRecordRules} from '../../Core/RecordFormTypes'
import type {FormSection} from '../../Core/RecordFormTypes'
import CustomTechnicalFields from './steps/CustomTechnicalFields'
import {useEffect, useRef, useState} from 'react'
import {Box, Button, Stack, Tab, Tabs, Typography} from '@mui/material'
import type {Dispatch, SetStateAction} from 'react'

import {TypeGate} from './components/TypeGate'
import {BaseStep} from './steps/BaseStep'
import {FinancialStep} from './steps/FinancialStep'
import {TechnicalStep} from './steps/TechnicalStep'
import {OwnerStep} from './steps/OwnerStep'
import {ImagesStep} from './steps/ImagesStep'
import {DescriptionStep} from './steps/DescriptionStep'
import {AdTextStep} from './steps/AdTextStep'
import {MODE_TITLE, STEPS_BY_MODE, STEP_CONTENT_HEIGHT} from './constants'
import type {PropertyType, RecordMode} from './types'

export function PropertyRecordForm({
    property,
    setProperty,
    resource,
    mode = 'file',
    editMode = false
}: {
    property: PropertyType
    setProperty: Dispatch<SetStateAction<PropertyType>>
    resource: string
    mode?: RecordMode
    editMode?:boolean
}) {
    const [activeTab, setActiveTab] = useState(0)
    const [choosingType, setChoosingType] = useState(false)
    const stepContent = useRef<HTMLDivElement>(null)

    const steps = STEPS_BY_MODE[mode]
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
    const section: FormSection = (mode === 'request'
        ? ['base', 'financial', 'technical', 'applicant', 'description'] as const
        : ['base', 'financial', 'technical', 'description'] as const)[activeTab] || 'base'
    const contract = rules?.builtins.contractType

    const goToStep = (step: number) => {
        setActiveTab(step)
        if (stepContent.current) stepContent.current.scrollTop = 0
    }

    const handleChangeType = () => {
        setChoosingType(true)
        setActiveTab(0)
    }

    if (!property) return null

    // پیش از شروع فرم (چه ثبت فایل، چه ثبت درخواست)، نوع باید مشخص شود
    if (!contract?.hidden && (choosingType || !property.contractType)) {
        return (
            <TypeGate
                value={property.contractType}
                hint={contract?.hint}
                title={
                    contract?.label?.trim() || (mode === 'request'
                        ? 'نوع درخواست را انتخاب کنید'
                        : mode === 'ad'
                        ? 'نوع معامله دیوارکوب را انتخاب کنید'
                        : 'نوع فایل را انتخاب کنید')
                }
                onSelect={(value) => {
                    setProperty((prev) => ({...prev, contractType: value}))
                    setChoosingType(false)
                }}
            />
        )
    }

    const stepProps = {property, setProperty, resource}

    const stepRenderers: Record<RecordMode, Array<() => React.ReactNode>> = {
        file: [
            () => <BaseStep {...stepProps} mode={mode} editMode={editMode} />,
            () => <Stack gap={2}>
                <FinancialStep {...stepProps} mode={mode} />
                <Typography component="h2" fontWeight={700}>اطلاعات مالک</Typography>
                <OwnerStep {...stepProps} mode={mode} />
            </Stack>,
            () => <TechnicalStep {...stepProps} mode={mode} />,
            () => <Stack gap={2}>
                <ImagesStep {...stepProps} />
                <DescriptionStep {...stepProps} />
            </Stack>,
        ],
        request: [
            () => <BaseStep {...stepProps} mode={mode} />,
            () => <FinancialStep {...stepProps} mode={mode} />,
            () => <TechnicalStep {...stepProps} mode={mode} />,
            () => <OwnerStep {...stepProps} mode={mode} />,
            () => <DescriptionStep {...stepProps} />,
        ],
        // «آگهی» همان فیلدهای فایل/درخواست را (با حذف/اضافه شدن مواردی طبق طرح آگهی) در یک
        // گام فشرده نشون می‌ده، به‌علاوه‌ی یک گام مجزا برای تنظیمات متن آگهی
        ad: [
            () => (
                <>
                    <BaseStep {...stepProps} mode={mode} />
                    <FinancialStep {...stepProps} mode={mode} />
                    <TechnicalStep {...stepProps} mode={mode} />
                </>
            ),
            () => <AdTextStep {...stepProps} />,
        ],
    }

    const renderStepContent = stepRenderers[mode][activeTab] ?? (() => null)

    return (
        <Stack spacing={3}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography variant="subtitle2" color="text.secondary">
                    {MODE_TITLE[mode]} · {property.contractType}
                </Typography>

                {!contract?.hidden && <Button type="button" size="small" onClick={handleChangeType}>
                    تغییر نوع
                </Button>}
            </Stack>

            <Tabs
                value={activeTab}
                onChange={(_, step) => goToStep(step)}
                variant="scrollable"
                scrollButtons="auto"
                allowScrollButtonsMobile
                sx={{
                    minHeight: 40,
                    borderBottom: 1,
                    borderColor: 'divider',
                    '& .MuiTab-root': {
                        minHeight: 40,
                        fontWeight: 600,
                    },
                }}
            >
                {steps.map((label) => (
                    <Tab key={label} label={label} />
                ))}
            </Tabs>

            {mode !== 'ad' && <Stack direction="row" spacing={1} flexWrap="wrap">
                {(activeTab > 0 || !contract?.hidden) && <Button type="button" variant="outlined"
                    onClick={() => activeTab > 0 ? goToStep(activeTab - 1) : handleChangeType()}>
                    بازگشت به مرحلهٔ قبل
                </Button>}
                {activeTab < steps.length - 1 && <Button type="button" variant="contained"
                    onClick={() => goToStep(activeTab + 1)}>
                    مرحلهٔ بعد
                </Button>}
            </Stack>}

            <Box
                ref={stepContent}
                sx={{
                    minHeight: STEP_CONTENT_HEIGHT,
                    maxHeight: STEP_CONTENT_HEIGHT,
                    overflowY: 'auto',
                    pr: 0.5,
                    pt: 1.5,
                }}
            >
                <FieldScope.Provider value={mode==='ad'?mode:`${mode}.${property.contractType==='رهن و اجاره'?'rent':'sale'}`}>
                    <RecordFormScope.Provider value={mode !== 'ad' && rules ? {kind: mode, builtins: rules.builtins} : null}>
                        {renderStepContent()}
                        {rules && <CustomTechnicalFields
                            fields={rules.fields.filter(field => field.section === section)} {...stepProps}/>}
                    </RecordFormScope.Provider>
                </FieldScope.Provider>
            </Box>
        </Stack>
    )
}


