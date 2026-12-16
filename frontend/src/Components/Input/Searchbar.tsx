import {FilterPanel} from '../Filter/FilterPanel'
import SearchIcon from '@mui/icons-material/Search'
import {Box, InputBase, Stack} from '@mui/material'
import {useEffect, useState} from 'react'
import {CustomFilter} from '../Filter/CustomFilter'

export function Searchbar(props) {
    const {filtersData, setParams, noFilters, params, view, onRefresh, refreshing} = props
    const [textFieldData, setTextfieldData] = useState(params.search || '')
    useEffect(()=>setTextfieldData(params.search || ''),[params.search])
    const handleChange = (event) => {
        const value = event.target.value
        setTextfieldData(value)
        setParams((filter) => {
            const newFilter = {...filter, page: 1}

            if (value === null) {
                delete newFilter.search
            } else {
                newFilter.search = value
            }

            if (!newFilter.ordering) {
                delete newFilter.ordering
            }

            return newFilter
        })
    }
    return (
        <FilterPanel onRefresh={onRefresh} refreshing={refreshing} view={view} onReset={()=>setParams(previous=>{const next={...previous,page:1,search:undefined};(filtersData||[]).forEach(item=>delete next[item.field]);return next})}><Box width="100%" mt={2}>
            <Stack direction="row" gap={1} alignItems="center" sx={{mb: 1.5, p: .5, border: '1px solid', borderColor: 'divider', borderRadius: '12px', maxWidth: 420}}>
                <SearchIcon sx={{mx: 1, color: 'text.secondary'}} />
                <InputBase placeholder={props.searchText || 'جستجو…'} value={textFieldData} onChange={handleChange} inputProps={{'aria-label': 'جستجو در فهرست'}} sx={{flex: 1, fontSize: 13}} />
            </Stack>

            {!noFilters && (
                    <CustomFilter filtersData={filtersData} setParams={setParams} params={params} />
            )}
        </Box></FilterPanel>
    )
}
