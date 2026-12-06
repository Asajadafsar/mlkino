import LoadingView from "../LoadingView";
import { Container } from "@mui/material";
import {Suspense} from "react";
import TitleHeader from "../Components/PropertyDetail/TitleHeader";
import FilesList from "../files/FilesList";

export default function page() {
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
        mt: 2,
      }}
    >
      <TitleHeader title="لیست فایل های vip" />
      <Suspense fallback={<LoadingView compact/>}><FilesList featured/></Suspense>
    </Container>
  );
}
