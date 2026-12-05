"use client";

import {useEffect, useState} from "react";
import {Alert, Snackbar} from "@mui/material";

type Feedback = {message: string; severity: "success" | "error"};

export function reportOperation(message: string, severity: Feedback["severity"]) {
  window.dispatchEvent(new CustomEvent<Feedback>("mlkino:operation", {detail: {message, severity}}));
}

export default function OperationFeedback() {
  const [feedback, setFeedback] = useState<Feedback>();
  useEffect(() => {
    const receive = (event: Event) => setFeedback((event as CustomEvent<Feedback>).detail);
    window.addEventListener("mlkino:operation", receive);
    return () => window.removeEventListener("mlkino:operation", receive);
  }, []);
  const close = () => setFeedback(undefined);
  return <Snackbar key={feedback?.message} open={Boolean(feedback)} autoHideDuration={5500}
    anchorOrigin={{vertical:"top", horizontal:"center"}} onClose={(_,reason) => {if (reason !== "clickaway") close();}}>
    <Alert variant="filled" severity={feedback?.severity} onClose={close}>{feedback?.message}</Alert>
  </Snackbar>;
}
