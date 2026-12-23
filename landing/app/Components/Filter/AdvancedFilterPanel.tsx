'use client'
import React, {useState} from 'react'
import { Box, Button, Divider, IconButton, Slider, TextField, Typography, Alert } from '@mui/material'
import TuneIcon from '@mui/icons-material/Tune'
import RefreshIcon from '@mui/icons-material/Refresh'
import CloseIcon from '@mui/icons-material/Close'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import LocalParkingIcon from '@mui/icons-material/LocalParking'
import ElevatorIcon from '@mui/icons-material/Elevator'
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined'
import BalconyIcon from '@mui/icons-material/Balcony'
import DeckIcon from '@mui/icons-material/Deck'

import {AREA_MIN, AREA_MAX, sliderAreaValue, rangeError, type FilterState, type RoomCount, type AmenityKey, type PropertyStatus} from '../../Core/publicFilters'
export {EMPTY_FILTERS} from '../../Core/publicFilters'
export type {FilterState} from '../../Core/publicFilters'
type DealType = FilterState['dealType']

// ==================== ثابت‌ها ====================
const BLUE = '#2159c4'
const BLUE_SOFT = '#e3ecfb'
const INK = '#111827'
const MUTED = '#6b7280'
const FIELD = '#f1f3f6'


const toFa = (n: number | string) =>
  String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)])

const DEAL_TYPES: { key: DealType; label: string }[] = [
  { key: 'buy', label: 'خرید و فروش' },
  { key: 'rent', label: 'رهن و اجاره' },
]

const ROOMS: { key: RoomCount; label: string }[] = [
  { key: 'all', label: 'همه' },
  { key: '1', label: '۱' },
  { key: '2', label: '۲' },
  { key: '3', label: '۳' },
  { key: '4+', label: '+۴' },
]

const AMENITIES: { key: AmenityKey; label: string; icon: React.ElementType }[] = [
  { key: 'privateDeed', label: 'پارکینگ', icon: LocalParkingIcon },
  { key: 'elevator', label: 'آسانسور', icon: ElevatorIcon },
  { key: 'warehouse', label: 'انباری', icon: Inventory2OutlinedIcon },
  { key: 'largeBalcony', label: 'بالکن', icon: BalconyIcon },
  { key: 'roofGarden', label: 'روف گاردن', icon: DeckIcon },
]

const STATUSES: {key: PropertyStatus; label: string}[] = [
  {key: 'empty', label: 'تخلیه'}, {key: 'owner', label: 'در اختیار مالک'}, {key: 'tenant', label: 'در اختیار مستأجر'},
]

// ==================== اجزای کمکی ====================
function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <Typography sx={{ fontWeight: 800, fontSize: '0.9rem', color: INK, mb: 1.5 }}>
      {children}
    </Typography>
  )
}

type Props = {
  value: FilterState
  onChange: (filters: FilterState) => void
  onReset: () => void
  onClose?: () => void
  embedded?: boolean
  hideArea?: boolean
  hideRooms?: boolean
}

export default function AdvancedFilterPanel({value: filters, onChange, onReset, onClose, embedded = false, hideArea = false, hideRooms = false}: Props) {
  const [sliderDraft, setSliderDraft] = useState<{source: string; range: FilterState['areaRange']} | null>(null)
  const areaSource = JSON.stringify(filters.areaRange)
  const set = <K extends keyof FilterState>(key: K, value: FilterState[K]) => {
    setSliderDraft(null)
    onChange({...filters, [key]: value})
  }
  const sliderRange = (value: number | number[]): FilterState['areaRange'] => {
    const [from, to] = value as number[]
    return [String(from), to === AREA_MAX ? '' : String(to)]
  }
  const toggleAmenity = (key: AmenityKey) => set('amenities', {...filters.amenities, [key]: !filters.amenities[key]})
  const toggleStatus = (status: PropertyStatus) => set('propertyStatus', filters.propertyStatus.includes(status) ? filters.propertyStatus.filter(value => value !== status) : [...filters.propertyStatus, status])
  const [minArea, maxArea] = sliderDraft?.source === areaSource ? sliderDraft.range : filters.areaRange

  return (
    <Box
      sx={{
        position: 'relative',
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: '#fff',
        overflow: 'hidden',
        ...(embedded
          ? { maxHeight: '90dvh' }
          : {
              borderRadius: '16px',
              border: '1px solid #eef0f4',
              boxShadow: '0 4px 20px rgba(20, 30, 60, 0.06)',
              maxHeight: { md: 'calc(100dvh - 32px)' },
            }),
      }}
    >
      {/* ==================== هدر (ثابت) ==================== */}
      <Box sx={{ px: { xs: 2, sm: 2.5 }, pt: { xs: 1.5, sm: 2.5 }, flexShrink: 0 }}>
        {/* دستگیره‌ی Bottom Sheet */}
        {embedded && (
          <Box
            sx={{ width: 40, height: 4, borderRadius: 2, bgcolor: '#d1d5db', mx: 'auto', mb: 1.5 }}
          />
        )}

        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            mb: 1.5,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <TuneIcon sx={{ color: BLUE, fontSize: 22 }} />
            <Typography component="h2" sx={{ fontWeight: 800, fontSize: '1.05rem', color: INK }}>
              فیلترهای پیشرفته
            </Typography>
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center' }}>
            <Button
              onClick={() => {setSliderDraft(null); onReset()}}
              size="small"
              startIcon={<RefreshIcon sx={{ fontSize: '16px !important' }} />}
              sx={{
                color: '#d32f2f',
                fontSize: '0.75rem',
                fontWeight: 700,
                minWidth: 'auto',
                px: 1,
                '&:hover': { backgroundColor: 'rgba(211, 47, 47, 0.06)' },
              }}
            >
              پاک کردن
            </Button>

            {onClose && (
              <IconButton
                onClick={() => {setSliderDraft(null); onClose()}}
                aria-label="بستن"
                size="small"
                sx={{ color: '#9ca3af', mx: 0.5 }}
              >
                <CloseIcon fontSize="small" />
              </IconButton>
            )}
          </Box>
        </Box>
        <Divider />
      </Box>

      {/* ==================== بدنه (اسکرول‌شونده) ==================== */}
      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          overscrollBehavior: 'contain',
          px: { xs: 2, sm: 2.5 },
          py: 2.5,
          display: 'flex',
          flexDirection: 'column',
          gap: 2.5,
        }}
      >
        {/* ==================== نوع معامله ==================== */}
        <Box>
          <SectionTitle>نوع معامله</SectionTitle>
          <Box sx={{ display: 'flex', gap: 1 }}>
            {DEAL_TYPES.map((item) => {
              const active = filters.dealType === item.key
              return (
                <Button
                  key={item.key}
                  onClick={() => set('dealType', item.key)}
                  aria-pressed={active}
                  sx={{
                    flex: 1,
                    py: 1.1,
                    minHeight: { xs: 44, md: 'auto' },
                    borderRadius: '10px',
                    fontSize: '0.8rem',
                    fontWeight: active ? 800 : 500,
                    color: active ? BLUE : MUTED,
                    backgroundColor: active ? BLUE_SOFT : FIELD,
                    border: '1px solid',
                    borderColor: active ? '#b9cff5' : 'transparent',
                    transition: 'all 0.2s ease',
                    '&:hover': { backgroundColor: active ? BLUE_SOFT : '#e8ebf0' },
                  }}
                >
                  {item.label}
                </Button>
              )
            })}
          </Box>
        </Box>

        {/* ==================== محدوده متراژ ==================== */}
        {!hideArea && <Box>
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 0.5,
              mb: 1,
            }}
          >
            <Typography sx={{ fontWeight: 800, fontSize: '0.9rem', color: INK }}>
              محدوده متراژ (مترمربع)
            </Typography>
            <Typography sx={{ fontWeight: 800, fontSize: '0.82rem', color: BLUE }}>
              {minArea ? toFa(minArea) : 'بدون حداقل'} تا {maxArea ? toFa(maxArea) : 'بدون حداکثر'}
            </Typography>
          </Box>

          <Box sx={{display: 'flex', gap: 1, mb: 2}}>
            <TextField label="حداقل متراژ" value={minArea} type="text" size="small" onChange={event => set('areaRange', [event.target.value, maxArea])} error={Boolean(rangeError(minArea, maxArea))} slotProps={{htmlInput: {inputMode: 'decimal', 'aria-label': 'حداقل متراژ'}}}/>
            <TextField label="حداکثر متراژ" value={maxArea} type="text" size="small" onChange={event => set('areaRange', [minArea, event.target.value])} error={Boolean(rangeError(minArea, maxArea))} slotProps={{htmlInput: {inputMode: 'decimal', 'aria-label': 'حداکثر متراژ'}}}/>
          </Box>
          {rangeError(minArea, maxArea) && <Alert severity="error">{rangeError(minArea, maxArea)}</Alert>}
          <Box sx={{ px: 1.5 }}>
            <Slider
              value={[sliderAreaValue(minArea, AREA_MIN), sliderAreaValue(maxArea, AREA_MAX)]}
              onChange={(_, value) => setSliderDraft({source: areaSource, range: sliderRange(value)})}
              onChangeCommitted={(_, value) => set('areaRange', sliderRange(value))}
              min={AREA_MIN}
              max={AREA_MAX}
              disableSwap
              getAriaLabel={() => 'محدوده متراژ'}
              sx={{
                color: BLUE,
                height: 8,
                touchAction: 'none',
                '& .MuiSlider-rail': { backgroundColor: '#e6eaf1', opacity: 1 },
                '& .MuiSlider-track': { border: 'none' },
                '& .MuiSlider-thumb': {
                  width: 18,
                  height: 18,
                  '@media (pointer: coarse)': { width: 26, height: 26 },
                  backgroundColor: '#fff',
                  border: `3px solid ${BLUE}`,
                  boxShadow: 'none',
                  '&:hover, &.Mui-focusVisible': {
                    boxShadow: '0 0 0 6px rgba(33, 89, 196, 0.16)',
                  },
                },
              }}
            />
          </Box>

          <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 0.25 }}>
            <Typography sx={{ color: '#9ca3af', fontSize: '0.7rem' }}>
              {toFa(AREA_MIN)} متر
            </Typography>
            <Typography sx={{ color: '#9ca3af', fontSize: '0.7rem' }}>
              +{toFa(AREA_MAX)} متر
            </Typography>
          </Box>
        </Box>}

        {/* ==================== تعداد اتاق خواب ==================== */}
        {!hideRooms && <Box>
          <SectionTitle>تعداد اتاق خواب</SectionTitle>
          <Box sx={{ display: 'flex', gap: 0.75 }}>
            {(filters.roomCount !== 'all' && !ROOMS.some(room => room.key === filters.roomCount) ? [...ROOMS, {key: filters.roomCount, label: `${filters.roomCount.endsWith('+') ? 'حداقل ' : ''}${toFa(filters.roomCount.replace('+', ''))}`} ] : ROOMS).map((item) => {
              const active = filters.roomCount === item.key
              return (
                <Button
                  key={item.key}
                  onClick={() => set('roomCount', item.key)}
                  aria-pressed={active}
                  sx={{
                    flex: 1,
                    minWidth: 0,
                    py: 1,
                    minHeight: { xs: 44, md: 'auto' },
                    borderRadius: '8px',
                    fontSize: '0.8rem',
                    fontWeight: 800,
                    color: active ? '#fff' : INK,
                    backgroundColor: active ? BLUE : FIELD,
                    transition: 'all 0.2s ease',
                    '&:hover': { backgroundColor: active ? '#1a4aa5' : '#e8ebf0' },
                  }}
                >
                  {item.label}
                </Button>
              )
            })}
          </Box>
        </Box>}

        {/* ==================== امکانات رفاهی و ساختمان ==================== */}
        <Box>
          <SectionTitle>امکانات رفاهی و ساختمان</SectionTitle>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.25 }}>
            {AMENITIES.map((item) => {
              const checked = filters.amenities[item.key]
              const Icon = item.icon
              return (
                <Box
                  key={item.key}
                  role="checkbox"
                  aria-checked={checked}
                  tabIndex={0}
                  onClick={() => toggleAmenity(item.key)}
                  onKeyDown={(e) => {
                    if (e.key === ' ' || e.key === 'Enter') {
                      e.preventDefault()
                      toggleAmenity(item.key)
                    }
                  }}
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1.5,
                    py: { xs: 1.4, md: 1 },
                    px: 0.5,
                    borderRadius: '8px',
                    cursor: 'pointer',
                    WebkitTapHighlightColor: 'transparent',
                    '&:hover': { backgroundColor: '#f8f9fb' },
                    '&:focus-visible': { outline: `2px solid ${BLUE}` },
                  }}
                >
                  {/* چک‌باکس */}
                  <Box
                    sx={{
                      width: 20,
                      height: 20,
                      flexShrink: 0,
                      borderRadius: '6px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      border: '2px solid',
                      borderColor: checked ? BLUE : '#9ca3af',
                      backgroundColor: checked ? BLUE : 'transparent',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    {checked && <CheckRoundedIcon sx={{ fontSize: 15, color: '#fff' }} />}
                  </Box>

                  <Typography
                    sx={{ flex: 1, fontSize: '0.82rem', color: checked ? INK : '#374151' }}
                  >
                    {item.label}
                  </Typography>

                  <Icon sx={{ fontSize: 20, color: '#2c5d9e' }} />
                </Box>
              )
            })}
          </Box>
        </Box>

        {/* ==================== وضعیت ملک ==================== */}
        <Box>
          <SectionTitle>وضعیت سکونت</SectionTitle>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
            {STATUSES.map((item) => {
              const active = filters.propertyStatus.includes(item.key)
              return (
                <Box
                  key={item.key}
                  component="button"
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleStatus(item.key)}
                  sx={{
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                    px: 1.5,
                    py: { xs: 1, md: 0.8 },
                    borderRadius: '10px',
                    fontSize: { xs: '0.8rem', md: '0.75rem' },
                    fontWeight: active ? 800 : 500,
                    color: active ? BLUE : '#374151',
                    backgroundColor: active ? '#d9e6fb' : FIELD,
                    border: '1px solid',
                    borderColor: active ? '#b9cff5' : 'transparent',
                    transition: 'all 0.2s ease',
                    WebkitTapHighlightColor: 'transparent',
                    '&:hover': { backgroundColor: active ? '#d9e6fb' : '#e8ebf0' },
                    '&:focus-visible': { outline: `2px solid ${BLUE}`, outlineOffset: 2 },
                  }}
                >
                  {item.label}
                </Box>
              )
            })}
          </Box>
        </Box>
      </Box>

    </Box>
  )
}
