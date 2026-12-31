import {Box, Button, Chip, Grid, Paper, Stack, Typography} from '@mui/material'
import {exactCurrency, type Allocation} from './officeDistribution'
const kinds:Record<string,string>={expert:'کارشناس',office:'دفتر اصلی',tax:'مالیات',partner_office:'دفتر همکار',unallocated:'تخصیص‌نیافته'}
export default function AllocationSummary({allocations,compact=false,onTransfer}:{allocations:Allocation[];compact?:boolean;onTransfer?:(allocation:Allocation)=>void}){
    if(compact)return <Stack direction="row" flexWrap="wrap" gap={1}>
        {allocations.map(a=><Chip key={a.key} variant="outlined" label={`${a.name}: ${exactCurrency(a.amount)}`}
            sx={{height:'auto','& .MuiChip-label':{whiteSpace:'normal',py:.75}}}/>)}
    </Stack>
    return <Grid container spacing={1.5}>{allocations.map(a=><Grid key={a.key} item xs={12} sm={6}>
        <Paper variant="outlined" sx={{p:2,borderRadius:3,minWidth:0}}><Stack spacing={1}>
            <Box><Typography variant="caption" color="text.secondary">{kinds[a.kind]}</Typography><Typography fontWeight={800} sx={{overflowWrap:'anywhere'}}>{a.name}</Typography></Box>
            {[['amount','سهم ثبت‌شده'],['earned','سهم حاصل از وصول'],['paid','پرداخت‌شده'],['balance','ماندهٔ قابل پرداخت']].map(([key,title])=>
                <Stack key={key} direction="row" justifyContent="space-between" gap={1}><Typography variant="body2" color="text.secondary">{title}</Typography><Typography variant="body2" fontWeight={700}>{exactCurrency(a[key as 'amount'])}</Typography></Stack>)}
            {onTransfer&&['expert','office','partner_office'].includes(a.kind)&&<Button variant="outlined" disabled={Number(a.balance)<=0} onClick={()=>onTransfer(a)}>کسر و انتقال از این سهم</Button>}
        </Stack></Paper>
    </Grid>)}</Grid>
}
