import {Box, Grid, Paper, Skeleton, Stack} from "@mui/material";
import type {CatalogView} from "../../Core/catalogViewPreference";

export default function CatalogSkeletons({view, more = false}: {view: CatalogView; more?: boolean}) {
  const list = view === "list";
  return <Grid container spacing={2} role="status" aria-live="polite" aria-label={more ? "در حال دریافت آگهی‌های بیشتر" : "در حال دریافت آگهی‌ها"}>
    {Array.from({length: list ? 3 : 6}, (_, index) => <Grid key={index} size={list ? 12 : {xs: 12, sm: 6, lg: 4, xl: 3}}>
      <Paper variant="outlined" aria-hidden="true" sx={{borderRadius: 3, overflow: "hidden", display: "flex", flexDirection: list ? "row" : "column", height: "100%"}}>
        <Skeleton variant="rectangular" animation="wave" sx={list ? {width: {xs: 120, sm: 210, md: 240, lg: 280}, minHeight: {xs: 200, sm: 240}, flexShrink: 0} : {width: "100%", height: 200}}/>
        <Stack sx={{p: {xs: 1.5, sm: 2}, gap: 1.5, flex: 1, minWidth: 0}}>
          <Skeleton width="75%" height={28}/>
          <Skeleton width="55%" height={20}/>
          <Box sx={{display: "flex", gap: 1}}>
            {[0, 1, 2].map(value => <Skeleton key={value} variant="rounded" width="30%" height={40}/>)}
          </Box>
          <Skeleton width="65%" height={32} sx={{mt: "auto"}}/>
          <Skeleton variant="rounded" height={36}/>
        </Stack>
      </Paper>
    </Grid>)}
  </Grid>;
}
