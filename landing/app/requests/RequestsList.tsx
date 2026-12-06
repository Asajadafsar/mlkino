import LoadingView from "../LoadingView";
import {Suspense} from "react";
import FilesList from "../files/FilesList";

export default function RequestsList() {
  return <Suspense fallback={<LoadingView compact/>}><FilesList kind="request"/></Suspense>;
}
