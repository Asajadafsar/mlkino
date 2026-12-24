"use client";

import {createContext} from "react";

export const PwaInstallContext = createContext({available: false, show: () => {}});
