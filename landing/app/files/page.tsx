import {redirect} from 'next/navigation'
import {legacyPropertyPath} from '../Core/publicDetailLink'
import LoadingView from "../LoadingView";
import React, { Suspense } from 'react'
import TitleHeader from '../Components/PropertyDetail/TitleHeader'
import { Container } from '@mui/material'
import FilesList from './FilesList'

export default async function FilesPage({searchParams}: {searchParams: Promise<{detail?: string | string[]}>}) {
  const target = legacyPropertyPath((await searchParams).detail)
  if (target) redirect(target)
  return (
     <Container
      maxWidth={false}
      sx={{
        px: {
          xs: 2,
          sm: 4,
        },
        width: "100%",
        maxWidth: "var(--page-max-width)",
        display: "flex",
        flexDirection: "column",
        gap: 3,
        mb: 5,
        mt:2
      }}
    >
        <TitleHeader title='لیست فایل های ملکی' />
        <Suspense fallback={<LoadingView compact/>}><FilesList/></Suspense>
    </Container>
  )
}
