import {Typography} from '@mui/material'
import {DocumentFields, FileTechnicalFields} from './FileTechnicalFields'
import CustomTechnicalFields from './CustomTechnicalFields'
import {useRecordFields} from '../RecordFormScope'
import {FloorChoices} from '../components/CheckboxChoices'
import {usePanelSettings} from '../../../Core/PanelSettingsContext'
import {
    AD_AMENITIES_OPTIONS,
    BUILD_YEAR_OPTIONS,
    COOLING_OPTIONS,
    DIRECTION_OPTIONS,
    FACADE_OPTIONS,
    FLOORING_OPTIONS,
    HEATING_OPTIONS,
    OCCUPANCY_OPTIONS,
} from '../constants'
import {AmenitiesGrid} from '../components/AmenitiesGrid'
import {CustomSelectField, CustomTextField, GridProducer} from '../shared'
import type {ModeStepProps} from '../types'
import {toSelectOptions} from '../utils'

export function TechnicalStep({property, setProperty, resource, mode}: ModeStepProps) {
    const isLand=['زمین','زمین و کلنگی','کشاورزی'].includes(property.propertyType)
    const presentation = useRecordFields()
    const {settings}=usePanelSettings()
    const rules = !presentation.form && mode === 'file' ? settings.technicalFields?.config?.[property.propertyType] : undefined
    const hidden = new Set(rules?.hiddenBuiltins)
    const custom = <CustomTechnicalFields fields={rules?.fields || []} property={property} setProperty={setProperty}/>
    if (mode === 'file' && property.propertyType !== 'آپارتمان') {
        return <><FileTechnicalFields property={property} setProperty={setProperty} hidden={hidden}/>{custom}</>
    }
    return (
        <>
            {mode === 'request' && property.propertyType !== 'آپارتمان'
                ? <FileTechnicalFields property={property} setProperty={setProperty} request/>
                : !hidden.has('documentType') && <DocumentFields property={property} setProperty={setProperty}/>}
            <GridProducer
                sx={{marginBottom: '16px'}}
                data={[
                    <CustomTextField
                        key="roomCount"
                        name="roomCount"
                        setData={setProperty}
                        resource={resource}
                        label="تعداد خواب"
                        defaultValue={property.roomCount}
                        thousandSeparator
                        wholeNumber
                    />,

                    // وضعیت اشغال و حمام در «آگهی» لازم نیستند
                    ...(mode !== 'file'
                        ? []
                        : [
                              <CustomSelectField
                                  key="occupancyStatus"
                                  name="occupancyStatus"
                                  setData={setProperty}
                                  resource={resource}
                                  label="وضعیت اشغال"
                                  defaultValue={property.occupancyStatus}
                                  options={toSelectOptions(OCCUPANCY_OPTIONS)}
                              />,

                              <CustomTextField
                                  key="bathroom"
                                  name="bathroom"
                                  setData={setProperty}
                                  resource={resource}
                                  label="حمام"
                                  defaultValue={property.bathroom}
                              />,
                          ]),

                    // سال ساخت فقط برای «آگهی» لازم است
                    ...((mode === 'ad'||mode==='file')&&!isLand
                        ? [
                              <CustomSelectField
                                  key="buildYear"
                                  name="buildYear"
                                  setData={setProperty}
                                  resource={resource}
                                  label="سال ساخت"
                                  defaultValue={property.buildYear}
                                  options={toSelectOptions(BUILD_YEAR_OPTIONS)}
                              />,
                          ]
                        : []),

                    // گرمایش/سرمایش/کف‌پوش/نما فقط برای ثبت فایل
                    ...(mode === 'file'
                        ? [
                              <CustomSelectField
                                  key="heating"
                                  name="heating"
                                  setData={setProperty}
                                  resource={resource}
                                  label="گرمایش"
                                  defaultValue={property.heating}
                                  options={toSelectOptions(HEATING_OPTIONS)}
                              />,

                              <CustomSelectField
                                  key="cooling"
                                  name="cooling"
                                  setData={setProperty}
                                  resource={resource}
                                  label="سرمایش"
                                  defaultValue={property.cooling}
                                  options={toSelectOptions(COOLING_OPTIONS)}
                              />,

                              <CustomSelectField
                                  key="flooring"
                                  name="flooring"
                                  setData={setProperty}
                                  resource={resource}
                                  label="کف پوش"
                                  defaultValue={property.flooring}
                                  options={toSelectOptions(FLOORING_OPTIONS)}
                              />,

                              <CustomSelectField
                                  key="facade"
                                  name="facade"
                                  setData={setProperty}
                                  resource={resource}
                                  label="نما"
                                  defaultValue={property.facade}
                                  options={toSelectOptions(FACADE_OPTIONS)}
                              />,
                          ]
                        : []),
  <CustomSelectField
                        key="direction"
                        name="direction"
                        setData={setProperty}
                        resource={resource}
                        label="جهت"
                        defaultValue={property.direction}
                        options={toSelectOptions(DIRECTION_OPTIONS)}
                    />,
                    mode === 'request' ? (
                        <FloorChoices key="floorPreferences" label="طبقات موردنظر" value={property.floorPreferences || []} onChange={next=>setProperty(prev=>({...prev,floorPreferences:next}))}/>
                    ) : (
                        <CustomTextField
                            key="totalFloor"
                            name="totalFloor"
                            setData={setProperty}
                            resource={resource}
                            label="تعداد کل طبقات"
                            defaultValue={property.totalFloor}
                            thousandSeparator
                            wholeNumber
                        />
                    ),
                    ...(mode === 'file' ? [
                        <CustomTextField
                            key="floor"
                            name="floor"
                            setData={setProperty}
                            resource={resource}
                            label="شماره طبقه"
                            defaultValue={property.floor}
                            thousandSeparator
                            wholeNumber
                            helperText="طبقات زیرزمین منفی، همکف ۰ و طبقات بالای همکف مثبت‌اند."
                        />,
                    ] : []),
                ].filter(element=>!hidden.has(String(element.key)) && (!isLand||!['roomCount','occupancyStatus','bathroom','heating','cooling','flooring','facade','totalFloor','floor','floorPreferences'].includes(String(element.key))))}
            />

            {!hidden.has('amenities') && presentation.visible('amenities') && <>
                {presentation.field('amenities')?.label && <Typography>{presentation.label('amenities', 'امکانات')}</Typography>}
                {presentation.hint('amenities') && <Typography variant="caption">{presentation.hint('amenities')}</Typography>}
                <AmenitiesGrid
                value={property.amenities}
                onChange={(next) =>
                    setProperty((prev) => ({
                        ...prev,
                        amenities: next,
                    }))
                }
                // در «آگهی» لیست نقاط قوت تبلیغاتی، جدا از امکانات فنی ساختمان است
                options={mode === 'ad' ? AD_AMENITIES_OPTIONS : undefined}
            /></>}
            {custom}
        </>
    )
}
